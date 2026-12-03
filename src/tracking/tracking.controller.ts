import { Controller, Get, Param } from '@nestjs/common';
import {
  ApiNotFoundResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { TrackingService } from './tracking.service';

@ApiTags('Order Tracking')
@Controller('orders/track')
export class TrackingController {
  constructor(private readonly trackingService: TrackingService) {}

  @Get(':orderNumber')
  @ApiOperation({
    summary: 'Get the public status and execution stage of an order',
  })
  @ApiParam({
    name: 'orderNumber',
    example: 'KGB-62C97F1DB3E1C5525F11CE6F6096373F',
  })
  @ApiNotFoundResponse({ description: 'Order not found.' })
  trackOrder(@Param('orderNumber') orderNumber: string) {
    return this.trackingService.trackOrder(orderNumber);
  }
}
