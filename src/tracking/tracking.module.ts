import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';
import { TrackingEvents } from './tracking-events';
import { TrackingController } from './tracking.controller';
import { TrackingGateway } from './tracking.gateway';
import { TrackingService } from './tracking.service';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [TrackingController],
  providers: [TrackingService, TrackingEvents, TrackingGateway],
  exports: [TrackingEvents],
})
export class TrackingModule {}
