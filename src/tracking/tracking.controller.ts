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
    summary: 'Track order status',
    description:
      'Public endpoint; authentication is not required. Use the orderNumber returned by POST /bookings. Returns only the mover decision and execution stage, and does not expose contact details or addresses.',
  })
  @ApiParam({
    name: 'orderNumber',
    description: 'Public order number returned by POST /bookings.',
    example: 'KGB-62C97F1DB3E1C5525F11CE6F6096373F',
  })
  @ApiNotFoundResponse({ description: 'Order not found.' })
  trackOrder(@Param('orderNumber') orderNumber: string) {
    return this.trackingService.trackOrder(orderNumber);
  }
}
