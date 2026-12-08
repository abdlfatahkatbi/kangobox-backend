import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  BoxStatus,
  MoverDecision,
  Prisma,
  UserRole,
  ExecutionStage,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TrackingEvents } from '../tracking/tracking-events';
import { AssignMoverDto } from './dto/assign-mover.dto';
import { MoverDecisionDto } from './dto/mover-decision.dto';
import { QueryMoverOrdersDto } from './dto/query-mover-orders.dto';
import { QueryOrdersDto } from './dto/query-orders.dto';
import { UpdateAdminOrderStageDto } from './dto/update-admin-order-stage.dto';
import { UpdateMoverLocationDto } from './dto/update-mover-location.dto';

const moverOrderSelect = {
  id: true,
  orderNumber: true,
  customerName: true,
  customerPhone: true,
  pickupAddress: true,
  dropoffAddress: true,
  pickupFloor: true,
  dropoffFloor: true,
  roomsCount: true,
  boxesCount: true,
  pickupLatitude: true,
  pickupLongitude: true,
  dropoffLatitude: true,
  dropoffLongitude: true,
  pickupScheduledAt: true,
  scheduledAt: true,
  moverDecision: true,
  rejectionReason: true,
  executionStage: true,
  boxRentalPrice: true,
  servicesTotal: true,
  estimatedTotal: true,
  createdAt: true,
  updatedAt: true,
  orderServices: {
    select: {
      id: true,
      quantity: true,
      unitPrice: true,
      service: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  },
  boxes: {
    select: {
      id: true,
      boxCode: true,
      boxName: true,
      room: true,
      isFragile: true,
      status: true,
    },
  },
} satisfies Prisma.OrderSelect;

const orderDetailsInclude = {
  customer: {
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
    },
  },
  mover: {
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
      isActive: true,
    },
  },
  orderServices: {
    include: {
      service: {
        select: {
          id: true,
          name: true,
          description: true,
        },
      },
    },
  },
  boxes: {
    select: {
      id: true,
      boxCode: true,
      boxName: true,
      room: true,
      isFragile: true,
      contents: true,
      status: true,
      createdAt: true,
      updatedAt: true,
    },
  },
  _count: {
    select: {
      boxes: true,
      stageLogs: true,
    },
  },
} satisfies Prisma.OrderInclude;

const orderDetailsWithStageHistoryInclude = {
  ...orderDetailsInclude,
  stageLogs: {
    orderBy: { changedAt: 'asc' },
    select: {
      previousStage: true,
      stage: true,
      reason: true,
      changedAt: true,
      actor: {
        select: {
          fullName: true,
          role: true,
        },
      },
    },
  },
} satisfies Prisma.OrderInclude;

const boxStatusByExecutionStage: Record<ExecutionStage, BoxStatus> = {
  [ExecutionStage.NOT_STARTED]: BoxStatus.PENDING,
  [ExecutionStage.PACKING]: BoxStatus.PACKED,
  [ExecutionStage.ON_THE_WAY]: BoxStatus.IN_TRANSIT,
  [ExecutionStage.DELIVERED]: BoxStatus.DELIVERED,
};

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly trackingEvents: TrackingEvents,
  ) {}

  async listOrders(query: QueryOrdersDto) {
    const where: Prisma.OrderWhereInput = {
      ...(query.moverDecision ? { moverDecision: query.moverDecision } : {}),
      ...(query.executionStage ? { executionStage: query.executionStage } : {}),
      ...(query.orderNumber
        ? { orderNumber: { contains: query.orderNumber, mode: 'insensitive' } }
        : {}),
    };
    const skip = (query.page - 1) * query.limit;

    const [orders, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        include: orderDetailsInclude,
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
      }),
      this.prisma.order.count({ where }),
    ]);

    return {
      items: orders,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async getOrderById(id: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: orderDetailsWithStageHistoryInclude,
    });

    if (!order) {
      throw new NotFoundException('Order not found');
    }

    return order;
  }

  async assignMover(orderId: string, dto: AssignMoverDto) {
    return this.prisma.$transaction(async (transaction) => {
      const mover = await transaction.user.findFirst({
        where: {
          id: dto.moverId,
          role: UserRole.MOVER,
          isActive: true,
        },
        select: { id: true },
      });

      if (!mover) {
        throw new NotFoundException('Active mover not found');
      }

      const order = await transaction.order.findUnique({
        where: { id: orderId },
        select: { id: true, moverDecision: true },
      });

      if (!order) {
        throw new NotFoundException('Order not found');
      }

      if (order.moverDecision !== MoverDecision.PENDING) {
        throw new ConflictException(
          'Mover can only be assigned while the order decision is pending',
        );
      }

      const update = await transaction.order.updateMany({
        where: {
          id: orderId,
          moverDecision: MoverDecision.PENDING,
        },
        data: { moverId: mover.id },
      });

      if (update.count === 0) {
        throw new ConflictException(
          'Order decision changed before the mover could be assigned',
        );
      }

      return transaction.order.findUniqueOrThrow({
        where: { id: orderId },
        include: orderDetailsInclude,
      });
    });
  }

  async overrideOrderStage(
    orderId: string,
    adminId: string,
    dto: UpdateAdminOrderStageDto,
  ) {
    const reason = dto.reason.trim();
    if (!reason || reason.length > 500) {
      throw new BadRequestException(
        'A reason of 1 to 500 characters is required for an admin stage override',
      );
    }

    const updated = await this.prisma.$transaction(async (transaction) => {
      const order = await transaction.order.findFirst({
        where: {
          id: orderId,
          moverDecision: MoverDecision.ACCEPTED,
        },
        select: { id: true, executionStage: true },
      });

      if (!order) {
        throw new NotFoundException('Accepted order not found');
      }

      if (order.executionStage === dto.stage) {
        throw new ConflictException(
          'Order is already at the requested execution stage',
        );
      }

      const update = await transaction.order.updateMany({
        where: {
          id: orderId,
          moverDecision: MoverDecision.ACCEPTED,
          executionStage: order.executionStage,
        },
        data: { executionStage: dto.stage },
      });

      if (update.count === 0) {
        throw new ConflictException(
          'Order stage changed before the admin override was recorded',
        );
      }

      await transaction.orderStageLog.create({
        data: {
          orderId,
          previousStage: order.executionStage,
          stage: dto.stage,
          reason,
          changedBy: adminId,
        },
      });
      await transaction.orderBox.updateMany({
        where: { orderId },
        data: { status: boxStatusByExecutionStage[dto.stage] },
      });

      return transaction.order.findUniqueOrThrow({
        where: { id: orderId },
        include: orderDetailsInclude,
      });
    });

    this.publishStage(orderId, updated);
    return updated;
  }

  /**
   * Lists every order assigned to the authenticated mover, with pagination and optional lifecycle filters.
   */
  async listMoverOrders(moverId: string, query: QueryMoverOrdersDto) {
    const where: Prisma.OrderWhereInput = {
      moverId,
      ...(query.moverDecision ? { moverDecision: query.moverDecision } : {}),
      ...(query.executionStage ? { executionStage: query.executionStage } : {}),
    };
    const skip = (query.page - 1) * query.limit;

    const [items, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        select: moverOrderSelect,
        orderBy: [{ scheduledAt: 'desc' }, { id: 'asc' }],
        skip,
        take: query.limit,
      }),
      this.prisma.order.count({ where }),
    ]);

    return {
      items,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  /**
   * Records an assigned mover's accept or reject decision exactly once.
   */
  async decideMoverOrder(
    orderId: string,
    moverId: string,
    dto: MoverDecisionDto,
  ) {
    const rejectionReason = dto.rejectionReason?.trim();

    if (
      dto.decision === MoverDecision.REJECTED &&
      (!rejectionReason || rejectionReason.length === 0)
    ) {
      throw new BadRequestException(
        'A rejection reason is required when rejecting an order',
      );
    }

    if (
      dto.decision === MoverDecision.ACCEPTED &&
      rejectionReason !== undefined
    ) {
      throw new BadRequestException(
        'A rejection reason must not be provided when accepting an order',
      );
    }

    return this.prisma.$transaction(async (transaction) => {
      const order = await transaction.order.findFirst({
        where: { id: orderId, moverId },
        select: { id: true, moverDecision: true },
      });

      if (!order) {
        throw new NotFoundException('Assigned order not found');
      }

      if (order.moverDecision !== MoverDecision.PENDING) {
        throw new ConflictException(
          'A decision has already been recorded for this order',
        );
      }

      const update = await transaction.order.updateMany({
        where: {
          id: orderId,
          moverId,
          moverDecision: MoverDecision.PENDING,
        },
        data: {
          moverDecision: dto.decision,
          rejectionReason:
            dto.decision === MoverDecision.REJECTED ? rejectionReason : null,
        },
      });

      if (update.count === 0) {
        throw new ConflictException(
          'Order decision changed before your decision was recorded',
        );
      }

      return transaction.order.findUniqueOrThrow({
        where: { id: orderId },
        select: moverOrderSelect,
      });
    });
  }

  /**
   * Advances an accepted assigned order by one stage and records the transition atomically.
   */
  async updateMoverOrderStage(
    orderId: string,
    moverId: string,
    nextStage: ExecutionStage,
  ) {
    const updated = await this.prisma.$transaction(async (transaction) => {
      const order = await transaction.order.findFirst({
        where: {
          id: orderId,
          moverId,
          moverDecision: MoverDecision.ACCEPTED,
        },
        select: { id: true, executionStage: true },
      });

      if (!order) {
        throw new NotFoundException('Accepted assigned order not found');
      }

      const allowedNextStages: Partial<Record<ExecutionStage, ExecutionStage>> =
        {
          [ExecutionStage.NOT_STARTED]: ExecutionStage.PACKING,
          [ExecutionStage.PACKING]: ExecutionStage.ON_THE_WAY,
          [ExecutionStage.ON_THE_WAY]: ExecutionStage.DELIVERED,
        };

      if (allowedNextStages[order.executionStage] !== nextStage) {
        throw new ConflictException(
          'Order can only advance to the next execution stage',
        );
      }

      const update = await transaction.order.updateMany({
        where: {
          id: orderId,
          moverId,
          moverDecision: MoverDecision.ACCEPTED,
          executionStage: order.executionStage,
        },
        data: { executionStage: nextStage },
      });

      if (update.count === 0) {
        throw new ConflictException(
          'Order stage changed before your update was recorded',
        );
      }

      await transaction.orderStageLog.create({
        data: {
          orderId,
          previousStage: order.executionStage,
          stage: nextStage,
          changedBy: moverId,
        },
      });
      await transaction.orderBox.updateMany({
        where: { orderId },
        data: { status: boxStatusByExecutionStage[nextStage] },
      });

      return transaction.order.findUniqueOrThrow({
        where: { id: orderId },
        select: moverOrderSelect,
      });
    });

    this.publishStage(orderId, updated);
    return updated;
  }

  /**
   * Stores the latest GPS position of the assigned mover and pushes it to the
   * clients watching the order. Allowed only while the accepted order is
   * ON_THE_WAY.
   */
  async updateMoverLocation(
    orderId: string,
    moverId: string,
    dto: UpdateMoverLocationDto,
  ) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, moverId },
      select: {
        id: true,
        orderNumber: true,
        moverDecision: true,
        executionStage: true,
      },
    });
    if (!order) {
      throw new NotFoundException('Assigned order not found');
    }

    const notTrackable =
      'Location can only be updated while the accepted order is ON_THE_WAY';
    if (
      order.moverDecision !== MoverDecision.ACCEPTED ||
      order.executionStage !== ExecutionStage.ON_THE_WAY
    ) {
      throw new ConflictException(notTrackable);
    }

    const updatedAt = new Date();
    const update = await this.prisma.order.updateMany({
      where: {
        id: orderId,
        moverId,
        moverDecision: MoverDecision.ACCEPTED,
        executionStage: ExecutionStage.ON_THE_WAY,
      },
      data: {
        moverLatitude: dto.latitude,
        moverLongitude: dto.longitude,
        moverLocationUpdatedAt: updatedAt,
      },
    });
    if (update.count === 0) {
      throw new ConflictException(notTrackable);
    }

    const moverLocation = {
      latitude: dto.latitude,
      longitude: dto.longitude,
      updatedAt: updatedAt.toISOString(),
    };
    this.trackingEvents.publishLocation({
      orderId,
      payload: {
        orderNumber: order.orderNumber,
        executionStage: ExecutionStage.ON_THE_WAY,
        moverLocation,
      },
    });
    return moverLocation;
  }

  private publishStage(
    orderId: string,
    order: { orderNumber: string; executionStage: ExecutionStage },
  ) {
    this.trackingEvents.publishStage({
      orderId,
      payload: {
        orderNumber: order.orderNumber,
        executionStage: order.executionStage,
      },
    });
  }
}
