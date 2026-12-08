import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { TrackingModule } from '../tracking/tracking.module';
import { MoverOrdersController } from './mover-orders.controller';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';

@Module({
  imports: [PrismaModule, TrackingModule],
  controllers: [OrdersController, MoverOrdersController],
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}
