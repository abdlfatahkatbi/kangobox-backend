import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { BoxStatus, Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { BoxesService } from './boxes.service';

describe('BoxesService', () => {
  const boxId = 'c0a80123-4567-489a-8abc-123456789012';
  const moverId = 'mover-user-id';
  const customerId = 'customer-user-id';
  const qrPayload = 'a'.repeat(64);
  const box = {
    id: boxId,
    orderId: 'order-id',
    boxCode: 'KGB-123-BOX-1',
    qrPayload,
    qrImageUrl: null as string | null,
    qrImagePublicId: null as string | null,
    boxName: 'Kitchen Box',
    room: 'Kitchen',
    isFragile: false,
    contents: ['Plates'],
    status: BoxStatus.PENDING,
    createdAt: new Date('2026-12-01T10:00:00.000Z'),
    updatedAt: new Date('2026-12-01T10:00:00.000Z'),
    order: { customerId, moverId },
  };
  const uploaded = {
    imageUrl:
      'https://res.cloudinary.com/test/image/authenticated/box/photo.png',
    publicId: 'kangobox/boxes/photo',
    format: 'png',
    bytes: 120,
    width: 1,
    height: 1,
  };

  const prisma = {
    $transaction: jest.fn(),
    order: {
      findUnique: jest.fn(),
    },
    orderBox: {
      create: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
  };
  const storage = {
    uploadImage: jest.fn(),
    deleteImage: jest.fn(),
    createPrivateAccessUrl: jest.fn(),
  };
  let service: BoxesService;

  const mover = { id: moverId, role: UserRole.MOVER };
  const customer = { id: customerId, role: UserRole.CUSTOMER };
  const admin = { id: 'admin-id', role: UserRole.ADMIN };
  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation((operations: Promise<unknown>[]) =>
      Promise.all(operations),
    );
    prisma.orderBox.findUnique.mockResolvedValue(box);
    prisma.orderBox.findMany.mockResolvedValue([box]);
    prisma.orderBox.count.mockResolvedValue(1);
    prisma.orderBox.update.mockResolvedValue(box);
    prisma.orderBox.updateMany.mockResolvedValue({ count: 1 });
    prisma.orderBox.create.mockResolvedValue(box);
    prisma.order.findUnique.mockResolvedValue({
      id: 'order-id',
      orderNumber: 'KGB-123',
      customerId,
      moverId,
    });
    storage.uploadImage.mockResolvedValue(uploaded);
    storage.deleteImage.mockResolvedValue(undefined);
    storage.createPrivateAccessUrl.mockReturnValue({
      url: 'https://signed.example/private.png',
      expiresAt: new Date('2026-12-01T10:05:00.000Z'),
    });

    service = new BoxesService(
      prisma as unknown as PrismaService,
      storage as unknown as StorageService,
    );
  });

  it('retrieves a box without exposing its QR payload or Cloudinary identifiers', async () => {
    const result = await service.findById(boxId, customer);

    expect(result).toEqual({
      id: box.id,
      orderId: box.orderId,
      boxCode: box.boxCode,
      boxName: box.boxName,
      room: box.room,
      isFragile: false,
      contents: ['Plates'],
      status: BoxStatus.PENDING,
      createdAt: box.createdAt,
      updatedAt: box.updatedAt,
    });
    expect(result).not.toHaveProperty('qrPayload');
    expect(result).not.toHaveProperty('qrImageUrl');
    expect(result).not.toHaveProperty('qrImagePublicId');
  });

  it('returns not found for missing boxes', async () => {
    prisma.orderBox.findUnique.mockResolvedValueOnce(null);

    await expect(service.findById(boxId, customer)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('lists only boxes for the mover assigned to their orders', async () => {
    await service.findAll(mover, { page: 2, limit: 10 });

    expect(prisma.orderBox.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { order: { moverId } },
        skip: 10,
        take: 10,
      }),
    );
  });

  it('lists only boxes belonging to the authenticated customer', async () => {
    await service.findAll(customer, { page: 1, limit: 20 });

    expect(prisma.orderBox.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { order: { customerId } },
      }),
    );
  });

  it('filters the listing by status without dropping the caller scope', async () => {
    await service.findAll(customer, {
      page: 1,
      limit: 20,
      status: BoxStatus.DELIVERED,
    });

    expect(prisma.orderBox.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { order: { customerId }, status: BoxStatus.DELIVERED },
      }),
    );
    expect(prisma.orderBox.count).toHaveBeenCalledWith({
      where: { order: { customerId }, status: BoxStatus.DELIVERED },
    });
  });

  it('exposes order context in the listing select', async () => {
    await service.findAll(admin, { page: 1, limit: 20 });

    expect(prisma.orderBox.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          order: {
            select: {
              orderNumber: true,
              scheduledAt: true,
              pickupScheduledAt: true,
              executionStage: true,
            },
          },
        }),
      }),
    );
  });

  it('counts boxes by status inside the mover scope', async () => {
    prisma.orderBox.count
      .mockResolvedValueOnce(12)
      .mockResolvedValueOnce(3)
      .mockResolvedValueOnce(4)
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(3);

    await expect(service.getStats(mover)).resolves.toEqual({
      total: 12,
      pending: 3,
      packed: 4,
      inTransit: 2,
      delivered: 3,
    });

    expect(prisma.orderBox.count).toHaveBeenCalledTimes(5);
    expect(prisma.orderBox.count).toHaveBeenCalledWith({
      where: { order: { moverId }, status: BoxStatus.PACKED },
    });
    expect(prisma.orderBox.count).toHaveBeenCalledWith({
      where: { order: { moverId }, status: BoxStatus.DELIVERED },
    });
  });

  it('counts every box for an admin', async () => {
    await service.getStats(admin);

    expect(prisma.orderBox.count).toHaveBeenCalledWith({ where: {} });
  });

  it('adds a box with the next code in the order sequence', async () => {
    prisma.orderBox.count.mockResolvedValue(2);

    await service.create(
      { orderId: 'order-id', boxName: 'Garage Box' },
      admin,
    );

    expect(prisma.order.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'order-id' } }),
    );
    expect(prisma.orderBox.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          orderId: 'order-id',
          boxCode: 'KGB-123-BOX-3',
          status: BoxStatus.PENDING,
          boxName: 'Garage Box',
        }),
      }),
    );
  });

  it('generates a fresh 64 hex QR payload for the new box', async () => {
    await service.create({ orderId: 'order-id' }, admin);

    const { data } = prisma.orderBox.create.mock.calls[0][0] as {
      data: { qrPayload: string };
    };
    expect(data.qrPayload).toMatch(/^[0-9a-f]{64}$/);
  });

  it('defaults isFragile and contents when the client omits them', async () => {
    await service.create({ orderId: 'order-id' }, admin);

    const { data } = prisma.orderBox.create.mock.calls[0][0] as {
      data: { isFragile: boolean; contents: string[] };
    };
    expect(data.isFragile).toBe(false);
    expect(data.contents).toEqual([]);
  });

  it('returns not found when the order does not exist', async () => {
    prisma.order.findUnique.mockResolvedValueOnce(null);

    await expect(
      service.create({ orderId: 'missing-order' }, admin),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.orderBox.create).not.toHaveBeenCalled();
  });

  it('rejects a mover adding a box to an order they are not assigned to', async () => {
    prisma.order.findUnique.mockResolvedValueOnce({
      id: 'order-id',
      orderNumber: 'KGB-123',
      customerId,
      moverId: 'someone-else',
    });

    await expect(service.create({ orderId: 'order-id' }, mover)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prisma.orderBox.create).not.toHaveBeenCalled();
  });

  it('lets the assigned mover and the owning customer add a box', async () => {
    await service.create({ orderId: 'order-id' }, mover);
    await service.create({ orderId: 'order-id' }, customer);

    expect(prisma.orderBox.create).toHaveBeenCalledTimes(2);
  });

  it('maps a duplicate box code to a conflict', async () => {
    prisma.orderBox.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );

    await expect(
      service.create({ orderId: 'order-id' }, admin),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('lets the owning customer update box details after booking', async () => {
    await service.update(
      boxId,
      { boxName: 'Office Box', isFragile: true, contents: ['Books'] },
      customer,
    );

    expect(prisma.orderBox.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: boxId },
        data: {
          boxName: 'Office Box',
          isFragile: true,
          contents: ['Books'],
        },
      }),
    );
  });

  it('updates only fields explicitly permitted by the update DTO for a mover', async () => {
    await service.update(
      boxId,
      { boxName: 'Office Box', isFragile: true, contents: ['Books'] },
      mover,
    );

    expect(prisma.orderBox.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: boxId },
        data: {
          boxName: 'Office Box',
          isFragile: true,
          contents: ['Books'],
        },
      }),
    );
  });

  it('rejects empty box updates', async () => {
    await expect(service.update(boxId, {}, admin)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.orderBox.update).not.toHaveBeenCalled();
  });

  it('rejects a mover who is not assigned to the box order', async () => {
    prisma.orderBox.findUnique.mockResolvedValueOnce({
      ...box,
      order: { customerId, moverId: 'different-mover-id' },
    });

    await expect(
      service.update(boxId, { room: 'Hall' }, mover),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.orderBox.update).not.toHaveBeenCalled();
  });

  it('rejects a customer from another order', async () => {
    prisma.orderBox.findUnique.mockResolvedValueOnce({
      ...box,
      order: { customerId: 'different-customer', moverId },
    });

    await expect(
      service.update(boxId, { room: 'Hall' }, customer),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.orderBox.update).not.toHaveBeenCalled();
  });

  it('generates a private QR image from the existing payload and persists its asset ID', async () => {
    const result = await service.getQrCode(boxId, mover);

    expect(storage.uploadImage).toHaveBeenCalledWith(
      expect.any(Buffer),
      'kangobox/boxes/qr',
    );
    expect(prisma.orderBox.updateMany).toHaveBeenCalledWith({
      where: { id: boxId, qrImageUrl: null, qrImagePublicId: null },
      data: {
        qrImageUrl: uploaded.imageUrl,
        qrImagePublicId: uploaded.publicId,
      },
    });
    expect(result).toEqual({
      boxId,
      boxCode: box.boxCode,
      imageUrl: 'https://signed.example/private.png',
      expiresAt: new Date('2026-12-01T10:05:00.000Z'),
    });
    expect(storage.createPrivateAccessUrl).toHaveBeenCalledWith(
      uploaded.publicId,
      'png',
    );
  });

  it('reuses an existing QR image instead of uploading a duplicate', async () => {
    prisma.orderBox.findUnique.mockResolvedValueOnce({
      ...box,
      qrImageUrl: uploaded.imageUrl,
      qrImagePublicId: uploaded.publicId,
    });

    await service.getQrCode(boxId, mover);

    expect(storage.uploadImage).not.toHaveBeenCalled();
    expect(prisma.orderBox.updateMany).not.toHaveBeenCalled();
  });

  it('cleans up an uploaded QR asset if its database write fails', async () => {
    prisma.orderBox.updateMany.mockRejectedValueOnce(
      new Error('database down'),
    );

    await expect(service.getQrCode(boxId, mover)).rejects.toBeInstanceOf(
      InternalServerErrorException,
    );
    expect(storage.deleteImage).toHaveBeenCalledWith(uploaded.publicId);
  });

  it('looks up a box by QR payload and returns only safe box information', async () => {
    const result = await service.findByQrPayload(qrPayload, customer);

    expect(prisma.orderBox.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { qrPayload } }),
    );
    expect(result).toEqual({
      boxCode: box.boxCode,
      boxName: box.boxName,
      room: box.room,
      isFragile: box.isFragile,
      contents: box.contents,
      status: box.status,
    });
    expect(result).not.toHaveProperty('qrPayload');
    expect(result).not.toHaveProperty('orderId');
  });

  it('prevents a mover from reading boxes assigned to someone else', async () => {
    prisma.orderBox.findUnique.mockResolvedValueOnce({
      ...box,
      order: { customerId, moverId: 'different-mover-id' },
    });

    await expect(
      service.findByQrPayload(qrPayload, mover),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
