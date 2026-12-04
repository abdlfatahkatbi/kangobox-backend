import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { BoxStatus, Prisma, UserRole } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import QRCode from 'qrcode';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService, UploadedImage } from '../storage/storage.service';
import { CreateBoxDto } from './dto/create-box.dto';
import { QueryBoxesDto } from './dto/query-boxes.dto';
import { UpdateBoxDto } from './dto/update-box.dto';
import { AuthenticatedUser } from './boxes.types';

const boxAccessSelect = {
  id: true,
  orderId: true,
  boxCode: true,
  qrPayload: true,
  qrImageUrl: true,
  qrImagePublicId: true,
  boxName: true,
  room: true,
  isFragile: true,
  contents: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  order: { select: { customerId: true, moverId: true } },
} satisfies Prisma.OrderBoxSelect;

const publicBoxSelect = {
  id: true,
  orderId: true,
  boxCode: true,
  boxName: true,
  room: true,
  isFragile: true,
  contents: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.OrderBoxSelect;

// The list is the only place that exposes order context (dates + order number).
const listBoxSelect = {
  ...publicBoxSelect,
  order: {
    select: {
      orderNumber: true,
      scheduledAt: true,
      pickupScheduledAt: true,
      executionStage: true,
    },
  },
} satisfies Prisma.OrderBoxSelect;

@Injectable()
export class BoxesService {
  private readonly logger = new Logger(BoxesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storageService: StorageService,
  ) {}

  async findAll(user: AuthenticatedUser, query: QueryBoxesDto) {
    const where = this.scopeToUser(user);
    if (query.status) where.status = query.status;

    const [items, total] = await this.prisma.$transaction([
      this.prisma.orderBox.findMany({
        where,
        select: listBoxSelect,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.orderBox.count({ where }),
    ]);

    return {
      items,
      meta: {
        total,
        page: query.page,
        limit: query.limit,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async getStats(user: AuthenticatedUser) {
    const where = this.scopeToUser(user);

    const [total, pending, packed, inTransit, delivered] = await this.prisma
      .$transaction([
        this.prisma.orderBox.count({ where }),
        this.prisma.orderBox.count({
          where: { ...where, status: BoxStatus.PENDING },
        }),
        this.prisma.orderBox.count({
          where: { ...where, status: BoxStatus.PACKED },
        }),
        this.prisma.orderBox.count({
          where: { ...where, status: BoxStatus.IN_TRANSIT },
        }),
        this.prisma.orderBox.count({
          where: { ...where, status: BoxStatus.DELIVERED },
        }),
      ]);

    return { total, pending, packed, inTransit, delivered };
  }

  private scopeToUser(user: AuthenticatedUser): Prisma.OrderBoxWhereInput {
    const where: Prisma.OrderBoxWhereInput = {};
    if (user.role === UserRole.MOVER) {
      where.order = { moverId: user.id };
    } else if (user.role === UserRole.CUSTOMER) {
      where.order = { customerId: user.id };
    }
    return where;
  }

  /**
   * Adds one box to an order the caller may access. The box code follows the
   * booking convention (`<orderNumber>-BOX-<n>`); order.boxesCount and the
   * price snapshot are deliberately not modified.
   */
  async create(dto: CreateBoxDto, user: AuthenticatedUser) {
    const order = await this.prisma.order.findUnique({
      where: { id: dto.orderId },
      select: { id: true, orderNumber: true, customerId: true, moverId: true },
    });
    if (!order) throw new NotFoundException('Order not found.');
    this.assertOrderAccess(order, user);

    const existingBoxes = await this.prisma.orderBox.count({
      where: { orderId: order.id },
    });

    try {
      return await this.prisma.orderBox.create({
        data: {
          orderId: order.id,
          boxCode: `${order.orderNumber}-BOX-${existingBoxes + 1}`,
          qrPayload: randomBytes(32).toString('hex'),
          status: BoxStatus.PENDING,
          boxName: dto.boxName,
          room: dto.room,
          isFragile: dto.isFragile ?? false,
          contents: dto.contents ?? [],
        },
        select: listBoxSelect,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'That box code is already in use. Please retry.',
        );
      }
      throw error;
    }
  }

  async findById(id: string, user: AuthenticatedUser) {
    const box = await this.findAccessibleBox(id, user);
    const {
      qrPayload: _qrPayload,
      qrImagePublicId: _qrImagePublicId,
      qrImageUrl: _qrImageUrl,
      order: _order,
      ...safeBox
    } = box;
    return safeBox;
  }

  async update(id: string, dto: UpdateBoxDto, user: AuthenticatedUser) {
    this.assertCanEditBox(user);
    await this.findAccessibleBox(id, user);

    const data: Prisma.OrderBoxUpdateInput = {};
    if (dto.boxName !== undefined) data.boxName = dto.boxName;
    if (dto.room !== undefined) data.room = dto.room;
    if (dto.isFragile !== undefined) data.isFragile = dto.isFragile;
    if (dto.contents !== undefined) data.contents = dto.contents;

    if (Object.keys(data).length === 0) {
      throw new BadRequestException(
        'At least one editable box field must be provided.',
      );
    }

    return this.prisma.orderBox.update({
      where: { id },
      data,
      select: publicBoxSelect,
    });
  }

  async getQrCode(id: string, user: AuthenticatedUser) {
    let box = await this.findAccessibleBox(id, user);
    if (box.qrImageUrl && box.qrImagePublicId) {
      return this.qrResponse(
        box.id,
        box.boxCode,
        box.qrImagePublicId,
        box.qrImageUrl,
      );
    }

    const qrBuffer = await QRCode.toBuffer(box.qrPayload, {
      type: 'png',
      errorCorrectionLevel: 'M',
    });
    const uploaded = await this.storageService.uploadImage(
      qrBuffer,
      'kangobox/boxes/qr',
    );

    let updateResult: { count: number };
    try {
      updateResult = await this.prisma.orderBox.updateMany({
        where: {
          id,
          qrImageUrl: null,
          qrImagePublicId: null,
        },
        data: {
          qrImageUrl: uploaded.imageUrl,
          qrImagePublicId: uploaded.publicId,
        },
      });
    } catch {
      await this.cleanupUploadedImage(uploaded);
      this.logger.error('Could not persist a generated QR image.');
      throw new InternalServerErrorException(
        'Could not save the QR code image.',
      );
    }

    if (updateResult.count === 0) {
      await this.cleanupUploadedImage(uploaded);
      box = await this.findAccessibleBox(id, user);
      if (!box.qrImageUrl || !box.qrImagePublicId) {
        throw new ConflictException(
          'The QR code image could not be generated. Please retry.',
        );
      }
      return this.qrResponse(
        box.id,
        box.boxCode,
        box.qrImagePublicId,
        box.qrImageUrl,
      );
    }

    return this.qrResponse(
      box.id,
      box.boxCode,
      uploaded.publicId,
      uploaded.imageUrl,
    );
  }

  async findByQrPayload(qrPayload: string, user: AuthenticatedUser) {
    const box = await this.prisma.orderBox.findUnique({
      where: { qrPayload },
      select: boxAccessSelect,
    });
    if (!box) throw new NotFoundException('Box not found.');
    this.assertOrderAccess(box.order, user);

    return {
      boxCode: box.boxCode,
      boxName: box.boxName,
      room: box.room,
      isFragile: box.isFragile,
      contents: box.contents,
      status: box.status,
    };
  }

  private async findAccessibleBox(id: string, user: AuthenticatedUser) {
    const box = await this.prisma.orderBox.findUnique({
      where: { id },
      select: boxAccessSelect,
    });
    if (!box) throw new NotFoundException('Box not found.');
    this.assertOrderAccess(box.order, user);
    return box;
  }

  private assertOrderAccess(
    order: { customerId: string | null; moverId: string | null },
    user: AuthenticatedUser,
  ) {
    if (user.role === UserRole.ADMIN) return;
    if (user.role === UserRole.MOVER && order.moverId === user.id) return;
    if (user.role === UserRole.CUSTOMER && order.customerId === user.id) return;
    throw new ForbiddenException('You are not authorized to access this box.');
  }

  private assertCanEditBox(user: AuthenticatedUser) {
    if (
      user.role !== UserRole.ADMIN &&
      user.role !== UserRole.MOVER &&
      user.role !== UserRole.CUSTOMER
    ) {
      throw new ForbiddenException(
        'Only an ADMIN, assigned MOVER, or owning CUSTOMER can edit box information.',
      );
    }
  }

  private qrResponse(
    boxId: string,
    boxCode: string,
    publicId: string,
    imageUrl: string,
  ) {
    const format = this.getImageFormat(imageUrl);
    const signed = this.storageService.createPrivateAccessUrl(publicId, format);
    return {
      boxId,
      boxCode,
      imageUrl: signed.url,
      expiresAt: signed.expiresAt,
    };
  }

  private getImageFormat(imageUrl: string) {
    const format = new URL(imageUrl).pathname.match(/\.([a-z0-9]+)$/i)?.[1];
    if (!format) {
      throw new InternalServerErrorException(
        'Private image metadata is unavailable.',
      );
    }
    return format.toLowerCase();
  }

  private async cleanupUploadedImage(image: UploadedImage) {
    try {
      await this.storageService.deleteImage(image.publicId);
    } catch {
      this.logger.error(
        'A private image asset could not be cleaned up after a database failure.',
      );
    }
  }
}
