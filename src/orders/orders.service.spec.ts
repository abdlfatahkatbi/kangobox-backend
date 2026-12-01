import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { MoverDecision, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AssignMoverDto } from './dto/assign-mover.dto';
import { QueryOrdersDto } from './dto/query-orders.dto';
import { OrdersService } from './orders.service';

describe('OrdersService', () => {
  let service: OrdersService;

  const transaction = {
    user: {
      findFirst: jest.fn(),
    },
    order: {
      findUnique: jest.fn(),
      updateMany: jest.fn(),
      findUniqueOrThrow: jest.fn(),
    },
  };

  const prisma = {
    $transaction: jest.fn(),
    order: {
      findMany: jest.fn(),
      count: jest.fn(),
      findUnique: jest.fn(),
    },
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
      transaction.order.findUnique.mockResolvedValue({ id: orderId, moverDecision });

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
});
