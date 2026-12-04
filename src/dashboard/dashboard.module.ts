import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module';
import { PrismaModule } from '../prisma/prisma.module';
import { DashboardController } from './dashboard.controller';
import { MoverDashboardController } from './mover-dashboard.controller';
import { DashboardService } from './dashboard.service';

@Module({
  imports: [PrismaModule, OrdersModule],
  controllers: [DashboardController, MoverDashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
