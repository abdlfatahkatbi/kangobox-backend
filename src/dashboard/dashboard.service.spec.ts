import { ExecutionStage, MoverDecision, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { DashboardService } from './dashboard.service';

describe('DashboardService', () => {
  const prisma = {
    order: { groupBy: jest.fn() },
    user: { groupBy: jest.fn() },
  };
  let service: DashboardService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new DashboardService(prisma as unknown as PrismaService);
  });

  it('returns order lifecycle and active/inactive people counts', async () => {
    prisma.order.groupBy
      .mockResolvedValueOnce([
        { moverDecision: MoverDecision.PENDING, _count: { _all: 4 } },
        { moverDecision: MoverDecision.ACCEPTED, _count: { _all: 3 } },
        { moverDecision: MoverDecision.REJECTED, _count: { _all: 1 } },
      ])
      .mockResolvedValueOnce([
        { executionStage: ExecutionStage.NOT_STARTED, _count: { _all: 2 } },
        { executionStage: ExecutionStage.PACKING, _count: { _all: 1 } },
        { executionStage: ExecutionStage.ON_THE_WAY, _count: { _all: 0 } },
        { executionStage: ExecutionStage.DELIVERED, _count: { _all: 0 } },
      ]);
    prisma.user.groupBy.mockResolvedValue([
      { role: UserRole.CUSTOMER, isActive: true, _count: { _all: 12 } },
      { role: UserRole.CUSTOMER, isActive: false, _count: { _all: 2 } },
      { role: UserRole.MOVER, isActive: true, _count: { _all: 5 } },
      { role: UserRole.MOVER, isActive: false, _count: { _all: 1 } },
    ]);

    await expect(service.getOverview()).resolves.toEqual({
      orders: {
        total: 8,
        byDecision: { PENDING: 4, ACCEPTED: 3, REJECTED: 1 },
        byExecutionStage: {
          NOT_STARTED: 2,
          PACKING: 1,
          ON_THE_WAY: 0,
          DELIVERED: 0,
        },
      },
      customers: { total: 14, active: 12, inactive: 2 },
      movers: { total: 6, active: 5, inactive: 1 },
    });
    expect(prisma.user.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { role: { in: [UserRole.CUSTOMER, UserRole.MOVER] } },
      }),
    );
    expect(prisma.order.groupBy).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        where: { moverDecision: MoverDecision.ACCEPTED },
      }),
    );
  });

  it('returns zero counts when there are no records', async () => {
    prisma.order.groupBy.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    prisma.user.groupBy.mockResolvedValue([]);

    await expect(service.getOverview()).resolves.toEqual({
      orders: {
        total: 0,
        byDecision: { PENDING: 0, ACCEPTED: 0, REJECTED: 0 },
        byExecutionStage: {
          NOT_STARTED: 0,
          PACKING: 0,
          ON_THE_WAY: 0,
          DELIVERED: 0,
        },
      },
      customers: { total: 0, active: 0, inactive: 0 },
      movers: { total: 0, active: 0, inactive: 0 },
    });
  });
});
