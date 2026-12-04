import { Injectable } from '@nestjs/common';
import { ExecutionStage, MoverDecision, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getOverview() {
    const [decisionGroups, stageGroups, userGroups] = await Promise.all([
      this.prisma.order.groupBy({
        by: ['moverDecision'],
        _count: { _all: true },
      }),
      this.prisma.order.groupBy({
        by: ['executionStage'],
        where: { moverDecision: MoverDecision.ACCEPTED },
        _count: { _all: true },
      }),
      this.prisma.user.groupBy({
        by: ['role', 'isActive'],
        where: { role: { in: [UserRole.CUSTOMER, UserRole.MOVER] } },
        _count: { _all: true },
      }),
    ]);

    const byDecision: Record<MoverDecision, number> = {
      [MoverDecision.PENDING]: 0,
      [MoverDecision.ACCEPTED]: 0,
      [MoverDecision.REJECTED]: 0,
    };
    for (const group of decisionGroups) {
      byDecision[group.moverDecision] = group._count._all;
    }

    const byExecutionStage: Record<ExecutionStage, number> = {
      [ExecutionStage.NOT_STARTED]: 0,
      [ExecutionStage.PACKING]: 0,
      [ExecutionStage.ON_THE_WAY]: 0,
      [ExecutionStage.DELIVERED]: 0,
    };
    for (const group of stageGroups) {
      byExecutionStage[group.executionStage] = group._count._all;
    }

    const people = {
      customers: { total: 0, active: 0, inactive: 0 },
      movers: { total: 0, active: 0, inactive: 0 },
    };
    for (const group of userGroups) {
      const key =
        group.role === UserRole.CUSTOMER
          ? 'customers'
          : group.role === UserRole.MOVER
            ? 'movers'
            : null;
      if (!key) continue;

      const count = group._count._all;
      people[key].total += count;
      if (group.isActive) {
        people[key].active += count;
      } else {
        people[key].inactive += count;
      }
    }

    return {
      orders: {
        total: Object.values(byDecision).reduce((sum, count) => sum + count, 0),
        byDecision,
        byExecutionStage,
      },
      ...people,
    };
  }
}
