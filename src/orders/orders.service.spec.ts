import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  BoxStatus,
  ExecutionStage,
  MoverDecision,
  UserRole,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AssignMoverDto } from './dto/assign-mover.dto';
import { MoverDecisionDto } from './dto/mover-decision.dto';
import { QueryMoverOrdersDto } from './dto/query-mover-orders.dto';
import { QueryOrdersDto } from './dto/query-orders.dto';
import { TrackingEvents } from '../tracking/tracking-events';
import { OrdersService } from './orders.service';

describe('OrdersService', () => {
  let service: OrdersService;

  const transaction = {
    user: {
      findFirst: jest.fn(),
    },
    order: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      updateMany: jest.fn(),
      findUniqueOrThrow: jest.fn(),
    },
    orderStageLog: {
      create: jest.fn(),
    },
    orderBox: {
      updateMany: jest.fn(),
    },
  };

  const prisma = {
    $transaction: jest.fn(),
    order: {
      findMany: jest.fn(),
      count: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      updateMany: jest.fn(),
    },
  };

  const trackingEvents = {
    publishLocation: jest.fn(),
    publishStage: jest.fn(),
  };

  const moverId = '9b03a836-8d75-4bbc-8ac7-8cb638e3c04b';
  const orderId = '838cbdd4-806a-442b-b3e6-fdf02f1d0df1';

  beforeEach(async () => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation(
      (callback: (tx: typeof transaction) => unknown) => callback(transaction),
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrdersService,
        { provide: PrismaService, useValue: prisma },
        { provide: TrackingEvents, useValue: trackingEvents },
      ],
    }).compile();

    service = module.get(OrdersService);
  });

  it('lists orders with filters and pagination metadata', async () => {
    const orders = [{ id: orderId }];
    prisma.order.findMany.mockResolvedValue(orders);
    prisma.order.count.mockResolvedValue(21);

    const query: QueryOrdersDto = {
      page: 2,
      limit: 10,
      moverDecision: MoverDecision.PENDING,
      orderNumber: 'KG-100',
    };

    const result = await service.listOrders(query);

    expect(prisma.order.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          moverDecision: MoverDecision.PENDING,
          orderNumber: { contains: 'KG-100', mode: 'insensitive' },
        },
        skip: 10,
        take: 10,
        orderBy: { createdAt: 'desc' },
      }),
    );
    expect(result).toEqual({
      items: orders,
      pagination: { page: 2, limit: 10, total: 21, totalPages: 3 },
    });
  });

  it('returns order details or not found', async () => {
    prisma.order.findUnique.mockResolvedValue({ id: orderId });
    await expect(service.getOrderById(orderId)).resolves.toEqual({
      id: orderId,
    });
    expect(prisma.order.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: orderId },
        include: expect.objectContaining({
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
        }),
      }),
    );

    prisma.order.findUnique.mockResolvedValue(null);
    await expect(service.getOrderById(orderId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('assigns or reassigns an active mover to an order with a pending decision', async () => {
    const orderDetails = { id: orderId, moverId };
    transaction.user.findFirst.mockResolvedValue({ id: moverId });
    transaction.order.findUnique.mockResolvedValue({
      id: orderId,
      moverDecision: MoverDecision.PENDING,
    });
    transaction.order.updateMany.mockResolvedValue({ count: 1 });
    transaction.order.findUniqueOrThrow.mockResolvedValue(orderDetails);

    const dto: AssignMoverDto = { moverId };
    await expect(service.assignMover(orderId, dto)).resolves.toEqual(
      orderDetails,
    );

    expect(transaction.user.findFirst).toHaveBeenCalledWith({
      where: { id: moverId, role: UserRole.MOVER, isActive: true },
      select: { id: true },
    });
    expect(transaction.order.updateMany).toHaveBeenCalledWith({
      where: { id: orderId, moverDecision: MoverDecision.PENDING },
      data: { moverId },
    });
  });

  it('rejects assignment to an inactive, missing, or non-mover user', async () => {
    transaction.user.findFirst.mockResolvedValue(null);

    await expect(
      service.assignMover(orderId, { moverId }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(transaction.order.updateMany).not.toHaveBeenCalled();
  });

  it('returns not found when the order does not exist', async () => {
    transaction.user.findFirst.mockResolvedValue({ id: moverId });
    transaction.order.findUnique.mockResolvedValue(null);

    await expect(
      service.assignMover(orderId, { moverId }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(transaction.order.updateMany).not.toHaveBeenCalled();
  });

  it.each([MoverDecision.ACCEPTED, MoverDecision.REJECTED])(
    'prevents reassignment after a mover decision of %s',
    async (moverDecision) => {
      transaction.user.findFirst.mockResolvedValue({ id: moverId });
      transaction.order.findUnique.mockResolvedValue({
        id: orderId,
        moverDecision,
      });

      await expect(
        service.assignMover(orderId, { moverId }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(transaction.order.updateMany).not.toHaveBeenCalled();
    },
  );

  it('returns conflict if the order decision changes during assignment', async () => {
    transaction.user.findFirst.mockResolvedValue({ id: moverId });
    transaction.order.findUnique.mockResolvedValue({
      id: orderId,
      moverDecision: MoverDecision.PENDING,
    });
    transaction.order.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.assignMover(orderId, { moverId }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(transaction.order.findUniqueOrThrow).not.toHaveBeenCalled();
  });

  it('lists all orders assigned to the mover, including historical decisions', async () => {
    const orders = [
      { id: 'old-order', moverDecision: MoverDecision.REJECTED },
      { id: 'new-order', moverDecision: MoverDecision.PENDING },
    ];
    prisma.order.findMany.mockResolvedValue(orders);
    prisma.order.count.mockResolvedValue(2);

    const query: QueryMoverOrdersDto = {
      page: 1,
      limit: 20,
    };
    const result = await service.listMoverOrders(moverId, query);

    expect(prisma.order.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { moverId },
        skip: 0,
        take: 20,
        orderBy: [{ scheduledAt: 'desc' }, { id: 'asc' }],
        select: expect.not.objectContaining({
          boxes: expect.objectContaining({
            select: expect.objectContaining({ qrPayload: true }),
          }),
        }),
      }),
    );
    expect(result.items).toEqual(orders);
    expect(result.pagination.total).toBe(2);
  });

  it('applies mover decision and execution-stage filters', async () => {
    prisma.order.findMany.mockResolvedValue([]);
    prisma.order.count.mockResolvedValue(0);

    await service.listMoverOrders(moverId, {
      page: 1,
      limit: 20,
      moverDecision: MoverDecision.ACCEPTED,
      executionStage: ExecutionStage.PACKING,
    });

    expect(prisma.order.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          moverId,
          moverDecision: MoverDecision.ACCEPTED,
          executionStage: ExecutionStage.PACKING,
        },
      }),
    );
  });

  it('accepts a pending order assigned to the mover', async () => {
    const acceptedOrder = {
      id: orderId,
      moverDecision: MoverDecision.ACCEPTED,
      rejectionReason: null,
    };
    transaction.order.findFirst.mockResolvedValue({
      id: orderId,
      moverDecision: MoverDecision.PENDING,
    });
    transaction.order.updateMany.mockResolvedValue({ count: 1 });
    transaction.order.findUniqueOrThrow.mockResolvedValue(acceptedOrder);

    const dto: MoverDecisionDto = {
      decision: MoverDecision.ACCEPTED,
    };
    await expect(
      service.decideMoverOrder(orderId, moverId, dto),
    ).resolves.toEqual(acceptedOrder);

    expect(transaction.order.findFirst).toHaveBeenCalledWith({
      where: { id: orderId, moverId },
      select: { id: true, moverDecision: true },
    });
    expect(transaction.order.updateMany).toHaveBeenCalledWith({
      where: {
        id: orderId,
        moverId,
        moverDecision: MoverDecision.PENDING,
      },
      data: {
        moverDecision: MoverDecision.ACCEPTED,
        rejectionReason: null,
      },
    });
  });

  it('rejects a pending order only with a non-empty reason', async () => {
    const rejectedOrder = {
      id: orderId,
      moverDecision: MoverDecision.REJECTED,
      rejectionReason: 'Schedule conflict',
    };
    transaction.order.findFirst.mockResolvedValue({
      id: orderId,
      moverDecision: MoverDecision.PENDING,
    });
    transaction.order.updateMany.mockResolvedValue({ count: 1 });
    transaction.order.findUniqueOrThrow.mockResolvedValue(rejectedOrder);

    await expect(
      service.decideMoverOrder(orderId, moverId, {
        decision: MoverDecision.REJECTED,
        rejectionReason: '  Schedule conflict  ',
      }),
    ).resolves.toEqual(rejectedOrder);

    expect(transaction.order.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          moverDecision: MoverDecision.REJECTED,
          rejectionReason: 'Schedule conflict',
        },
      }),
    );
  });

  it.each([undefined, '', '   '])(
    'rejects a rejection decision without a meaningful reason',
    async (rejectionReason) => {
      await expect(
        service.decideMoverOrder(orderId, moverId, {
          decision: MoverDecision.REJECTED,
          rejectionReason,
        } as MoverDecisionDto),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    },
  );

  it('rejects a rejection reason on an acceptance decision', async () => {
    await expect(
      service.decideMoverOrder(orderId, moverId, {
        decision: MoverDecision.ACCEPTED,
        rejectionReason: 'Not applicable',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('does not disclose orders that are not assigned to the mover', async () => {
    transaction.order.findFirst.mockResolvedValue(null);

    await expect(
      service.decideMoverOrder(orderId, moverId, {
        decision: MoverDecision.ACCEPTED,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(transaction.order.updateMany).not.toHaveBeenCalled();
  });

  it('does not allow changing a decision already made', async () => {
    transaction.order.findFirst.mockResolvedValue({
      id: orderId,
      moverDecision: MoverDecision.ACCEPTED,
    });

    await expect(
      service.decideMoverOrder(orderId, moverId, {
        decision: MoverDecision.REJECTED,
        rejectionReason: 'Changed my mind',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(transaction.order.updateMany).not.toHaveBeenCalled();
  });

  it('returns conflict when concurrent decision updates win the race', async () => {
    transaction.order.findFirst.mockResolvedValue({
      id: orderId,
      moverDecision: MoverDecision.PENDING,
    });
    transaction.order.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.decideMoverOrder(orderId, moverId, {
        decision: MoverDecision.ACCEPTED,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(transaction.order.findUniqueOrThrow).not.toHaveBeenCalled();
  });

  it('advances an accepted order to the next stage and records the mover', async () => {
    const updatedOrder = {
      id: orderId,
      executionStage: ExecutionStage.PACKING,
    };
    transaction.order.findFirst.mockResolvedValue({
      id: orderId,
      executionStage: ExecutionStage.NOT_STARTED,
    });
    transaction.order.updateMany.mockResolvedValue({ count: 1 });
    transaction.order.findUniqueOrThrow.mockResolvedValue(updatedOrder);

    await expect(
      service.updateMoverOrderStage(orderId, moverId, ExecutionStage.PACKING),
    ).resolves.toEqual(updatedOrder);

    expect(transaction.order.findFirst).toHaveBeenCalledWith({
      where: {
        id: orderId,
        moverId,
        moverDecision: MoverDecision.ACCEPTED,
      },
      select: { id: true, executionStage: true },
    });
    expect(transaction.order.updateMany).toHaveBeenCalledWith({
      where: {
        id: orderId,
        moverId,
        moverDecision: MoverDecision.ACCEPTED,
        executionStage: ExecutionStage.NOT_STARTED,
      },
      data: { executionStage: ExecutionStage.PACKING },
    });
    expect(transaction.orderStageLog.create).toHaveBeenCalledWith({
      data: {
        orderId,
        previousStage: ExecutionStage.NOT_STARTED,
        stage: ExecutionStage.PACKING,
        changedBy: moverId,
      },
    });
    expect(transaction.orderBox.updateMany).toHaveBeenCalledWith({
      where: { orderId },
      data: { status: BoxStatus.PACKED },
    });
  });

  it.each([
    [ExecutionStage.NOT_STARTED, ExecutionStage.PACKING, BoxStatus.PACKED],
    [ExecutionStage.PACKING, ExecutionStage.ON_THE_WAY, BoxStatus.IN_TRANSIT],
    [ExecutionStage.ON_THE_WAY, ExecutionStage.DELIVERED, BoxStatus.DELIVERED],
  ] as const)(
    'synchronizes boxes from %s to %s with status %s',
    async (currentStage, nextStage, boxStatus) => {
      transaction.order.findFirst.mockResolvedValue({
        id: orderId,
        executionStage: currentStage,
      });
      transaction.order.updateMany.mockResolvedValue({ count: 1 });
      transaction.order.findUniqueOrThrow.mockResolvedValue({ id: orderId });

      await service.updateMoverOrderStage(orderId, moverId, nextStage);

      expect(transaction.orderBox.updateMany).toHaveBeenCalledWith({
        where: { orderId },
        data: { status: boxStatus },
      });
    },
  );

  it('lets an admin correct an accepted order stage with an audited reason', async () => {
    const adminId = 'c0d157a8-07cc-4fea-97d2-8b8887edbce7';
    const correctedOrder = {
      id: orderId,
      executionStage: ExecutionStage.PACKING,
    };
    transaction.order.findFirst.mockResolvedValue({
      id: orderId,
      executionStage: ExecutionStage.DELIVERED,
    });
    transaction.order.updateMany.mockResolvedValue({ count: 1 });
    transaction.orderStageLog.create.mockResolvedValue({});
    transaction.order.findUniqueOrThrow.mockResolvedValue(correctedOrder);

    await expect(
      service.overrideOrderStage(orderId, adminId, {
        stage: ExecutionStage.PACKING,
        reason: '  Correcting an incorrect stage  ',
      }),
    ).resolves.toEqual(correctedOrder);

    expect(transaction.order.updateMany).toHaveBeenCalledWith({
      where: {
        id: orderId,
        moverDecision: MoverDecision.ACCEPTED,
        executionStage: ExecutionStage.DELIVERED,
      },
      data: { executionStage: ExecutionStage.PACKING },
    });
    expect(transaction.orderStageLog.create).toHaveBeenCalledWith({
      data: {
        orderId,
        previousStage: ExecutionStage.DELIVERED,
        stage: ExecutionStage.PACKING,
        reason: 'Correcting an incorrect stage',
        changedBy: adminId,
      },
    });
    expect(transaction.orderBox.updateMany).toHaveBeenCalledWith({
      where: { orderId },
      data: { status: BoxStatus.PACKED },
    });
  });

  it('requires an admin override reason and rejects unchanged stages', async () => {
    await expect(
      service.overrideOrderStage(orderId, moverId, {
        stage: ExecutionStage.PACKING,
        reason: '   ',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();

    transaction.order.findFirst.mockResolvedValue({
      id: orderId,
      executionStage: ExecutionStage.PACKING,
    });
    await expect(
      service.overrideOrderStage(orderId, moverId, {
        stage: ExecutionStage.PACKING,
        reason: 'No change',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(transaction.order.updateMany).not.toHaveBeenCalled();
    expect(transaction.orderStageLog.create).not.toHaveBeenCalled();
  });

  it('rejects admin stage overrides for non-accepted orders', async () => {
    transaction.order.findFirst.mockResolvedValue(null);

    await expect(
      service.overrideOrderStage(orderId, moverId, {
        stage: ExecutionStage.PACKING,
        reason: 'Order is not accepted',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(transaction.order.updateMany).not.toHaveBeenCalled();
    expect(transaction.orderStageLog.create).not.toHaveBeenCalled();
  });

  it('returns conflict when the stage changes during an admin override', async () => {
    transaction.order.findFirst.mockResolvedValue({
      id: orderId,
      executionStage: ExecutionStage.DELIVERED,
    });
    transaction.order.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.overrideOrderStage(orderId, moverId, {
        stage: ExecutionStage.PACKING,
        reason: 'Correcting a stage',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(transaction.orderStageLog.create).not.toHaveBeenCalled();
    expect(transaction.order.findUniqueOrThrow).not.toHaveBeenCalled();
  });

  it('rejects orders that are not assigned to the mover or not accepted', async () => {
    transaction.order.findFirst.mockResolvedValue(null);

    await expect(
      service.updateMoverOrderStage(orderId, moverId, ExecutionStage.PACKING),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(transaction.order.updateMany).not.toHaveBeenCalled();
    expect(transaction.orderStageLog.create).not.toHaveBeenCalled();
  });

  it.each([
    [ExecutionStage.NOT_STARTED, ExecutionStage.ON_THE_WAY],
    [ExecutionStage.PACKING, ExecutionStage.DELIVERED],
    [ExecutionStage.ON_THE_WAY, ExecutionStage.PACKING],
    [ExecutionStage.DELIVERED, ExecutionStage.DELIVERED],
  ])(
    'rejects skipped, backwards, or repeated stage transitions',
    async (currentStage, nextStage) => {
      transaction.order.findFirst.mockResolvedValue({
        id: orderId,
        executionStage: currentStage,
      });

      await expect(
        service.updateMoverOrderStage(orderId, moverId, nextStage),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(transaction.order.updateMany).not.toHaveBeenCalled();
      expect(transaction.orderStageLog.create).not.toHaveBeenCalled();
    },
  );

  it('returns conflict if another request advances the stage first', async () => {
    transaction.order.findFirst.mockResolvedValue({
      id: orderId,
      executionStage: ExecutionStage.NOT_STARTED,
    });
    transaction.order.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.updateMoverOrderStage(orderId, moverId, ExecutionStage.PACKING),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(transaction.orderStageLog.create).not.toHaveBeenCalled();
    expect(transaction.order.findUniqueOrThrow).not.toHaveBeenCalled();
  });

  it('publishes a stage event after a mover advances the stage', async () => {
    transaction.order.findFirst.mockResolvedValue({
      id: orderId,
      executionStage: ExecutionStage.PACKING,
    });
    transaction.order.updateMany.mockResolvedValue({ count: 1 });
    transaction.order.findUniqueOrThrow.mockResolvedValue({
      id: orderId,
      orderNumber: 'KGB-1',
      executionStage: ExecutionStage.ON_THE_WAY,
    });

    await service.updateMoverOrderStage(
      orderId,
      moverId,
      ExecutionStage.ON_THE_WAY,
    );

    expect(trackingEvents.publishStage).toHaveBeenCalledWith({
      orderId,
      payload: { orderNumber: 'KGB-1', executionStage: 'ON_THE_WAY' },
    });
  });

  it('does not publish a stage event when the stage update fails', async () => {
    transaction.order.findFirst.mockResolvedValue({
      id: orderId,
      executionStage: ExecutionStage.NOT_STARTED,
    });
    transaction.order.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.updateMoverOrderStage(orderId, moverId, ExecutionStage.PACKING),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(trackingEvents.publishStage).not.toHaveBeenCalled();
  });

  describe('updateMoverLocation', () => {
    const dto = { latitude: 33.512, longitude: 36.277 };
    const onTheWay = {
      id: orderId,
      orderNumber: 'KGB-1',
      moverDecision: MoverDecision.ACCEPTED,
      executionStage: ExecutionStage.ON_THE_WAY,
    };

    it('stores the position and publishes it to watchers', async () => {
      prisma.order.findFirst.mockResolvedValue(onTheWay);
      prisma.order.updateMany.mockResolvedValue({ count: 1 });

      const result = await service.updateMoverLocation(orderId, moverId, dto);

      expect(prisma.order.findFirst).toHaveBeenCalledWith({
        where: { id: orderId, moverId },
        select: expect.any(Object),
      });
      expect(prisma.order.updateMany).toHaveBeenCalledWith({
        where: {
          id: orderId,
          moverId,
          moverDecision: MoverDecision.ACCEPTED,
          executionStage: ExecutionStage.ON_THE_WAY,
        },
        data: {
          moverLatitude: 33.512,
          moverLongitude: 36.277,
          moverLocationUpdatedAt: expect.any(Date),
        },
      });
      expect(result).toEqual({
        latitude: 33.512,
        longitude: 36.277,
        updatedAt: expect.any(String),
      });
      expect(trackingEvents.publishLocation).toHaveBeenCalledWith({
        orderId,
        payload: {
          orderNumber: 'KGB-1',
          executionStage: ExecutionStage.ON_THE_WAY,
          moverLocation: result,
        },
      });
    });

    it('returns not found for orders not assigned to this mover', async () => {
      prisma.order.findFirst.mockResolvedValue(null);

      await expect(
        service.updateMoverLocation(orderId, moverId, dto),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.order.updateMany).not.toHaveBeenCalled();
      expect(trackingEvents.publishLocation).not.toHaveBeenCalled();
    });

    it.each([
      [MoverDecision.ACCEPTED, ExecutionStage.PACKING],
      [MoverDecision.ACCEPTED, ExecutionStage.DELIVERED],
      [MoverDecision.PENDING, ExecutionStage.ON_THE_WAY],
    ])(
      'rejects location updates when decision=%s and stage=%s',
      async (moverDecision, executionStage) => {
        prisma.order.findFirst.mockResolvedValue({
          ...onTheWay,
          moverDecision,
          executionStage,
        });

        await expect(
          service.updateMoverLocation(orderId, moverId, dto),
        ).rejects.toBeInstanceOf(ConflictException);
        expect(prisma.order.updateMany).not.toHaveBeenCalled();
        expect(trackingEvents.publishLocation).not.toHaveBeenCalled();
      },
    );

    it('returns conflict if the stage changes before the update lands', async () => {
      prisma.order.findFirst.mockResolvedValue(onTheWay);
      prisma.order.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.updateMoverLocation(orderId, moverId, dto),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(trackingEvents.publishLocation).not.toHaveBeenCalled();
    });
  });
});
