import { Module } from '@nestjs/common';
import { ServicesService } from './services.service.js';
import {
  AdminServicesController,
  ServicesController,
} from './services.controller.js';

@Module({
  controllers: [ServicesController, AdminServicesController],
  providers: [ServicesService],
  exports: [ServicesService],
})
export class ServicesModule {}
