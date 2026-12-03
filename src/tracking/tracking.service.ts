import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class TrackingService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Returns only the public lifecycle status of an order identified by its random order number.
   */
  async trackOrder(orderNumber: string) {
    const order = await this.prisma.order.findUnique({
      where: { orderNumber },
      select: {
        orderNumber: true,
        moverDecision: true,
        executionStage: true,
      },
    });

    if (!order) {
      throw new NotFoundException('Order not found.');
    }

    return {
      orderNumber: order.orderNumber,
      status: order.moverDecision,
      stage: order.executionStage,
    };
  }
}
