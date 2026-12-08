import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { BoxStatus, Prisma } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { PricingService } from '../pricing/pricing.service';
import { buildTrackingView, trackingViewSelect } from '../tracking/tracking-view';
import { CreateBookingDto } from './dto/create-booking.dto';
import { EstimateBookingDto } from './dto/estimate-booking.dto';
import { QueryBookingsDto } from './dto/query-bookings.dto';

const bookingSelect = {
  orderNumber: true,
  customerName: true,
  customerPhone: true,
  pickupAddress: true,
  dropoffAddress: true,
  pickupFloor: true,
  dropoffFloor: true,
  roomsCount: true,
  boxesCount: true,
  pickupLatitude: true,
  pickupLongitude: true,
  dropoffLatitude: true,
  dropoffLongitude: true,
  pickupScheduledAt: true,
  scheduledAt: true,
  moverDecision: true,
  executionStage: true,
  boxRentalPrice: true,
  servicesTotal: true,
  estimatedTotal: true,
} satisfies Prisma.OrderSelect;

const bookingListSelect = {
  id: true,
  orderNumber: true,
  executionStage: true,
  moverDecision: true,
  pickupScheduledAt: true,
  scheduledAt: true,
  boxesCount: true,
  estimatedTotal: true,
  pickupAddress: true,
  dropoffAddress: true,
  createdAt: true,
} satisfies Prisma.OrderSelect;

@Injectable()
export class BookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pricingService: PricingService,
  ) {}

  async estimate(dto: EstimateBookingDto) {
    try {
      const estimate = await this.pricingService.calculateEstimate(
        dto.boxesCount,
        dto.services ?? [],
      );

      return {
        boxRentalPrice: estimate.boxRentalPrice.toFixed(2),
        boxesCost: estimate.boxesCost.toFixed(2),
        servicesTotal: estimate.servicesTotal.toFixed(2),
        estimatedTotal: estimate.estimatedTotal.toFixed(2),
        services: estimate.services.map(
          ({ serviceId, serviceName, quantity, unitPrice, total }) => ({
            serviceId,
            serviceName,
            quantity,
            unitPrice: unitPrice.toFixed(2),
            total: total.toFixed(2),
          }),
        ),
      };
    } catch (error) {
      this.throwIfPricingUnavailable(error);
      throw error;
    }
  }

  async create(dto: CreateBookingDto, customerId: string) {
    if (!customerId) {
      throw new BadRequestException('An authenticated customer is required.');
    }

    try {
      const { order, estimate } = await this.prisma.$transaction(
        async (transaction) => {
          const estimate = await this.pricingService.calculateEstimate(
            dto.boxesCount,
            dto.services ?? [],
            transaction,
          );
          const orderNumber = `KGB-${randomBytes(16).toString('hex').toUpperCase()}`;

          const createdOrder = await transaction.order.create({
            data: {
              orderNumber,
              customerId,
              customerName: dto.customerName,
              customerPhone: dto.customerPhone,
              pickupAddress: dto.pickupAddress,
              dropoffAddress: dto.dropoffAddress,
              pickupFloor: dto.pickupFloor,
              dropoffFloor: dto.dropoffFloor,
              roomsCount: dto.roomsCount,
              boxesCount: dto.boxesCount,
              pickupLatitude: dto.pickupLatitude ?? null,
              pickupLongitude: dto.pickupLongitude ?? null,
              dropoffLatitude: dto.dropoffLatitude ?? null,
              dropoffLongitude: dto.dropoffLongitude ?? null,
              pickupScheduledAt: dto.pickupScheduledAt
                ? new Date(dto.pickupScheduledAt)
                : null,
              scheduledAt: new Date(dto.scheduledAt),
              boxRentalPrice: estimate.boxRentalPrice,
              servicesTotal: estimate.servicesTotal,
              estimatedTotal: estimate.estimatedTotal,
            },
            select: { id: true },
          });

          if (estimate.services.length > 0) {
            await transaction.orderService.createMany({
              data: estimate.services.map((service) => ({
                orderId: createdOrder.id,
                serviceId: service.serviceId,
                quantity: service.quantity,
                unitPrice: service.unitPrice,
              })),
            });
          }

          await transaction.orderBox.createMany({
            data: Array.from({ length: dto.boxesCount }, (_, index) => ({
              orderId: createdOrder.id,
              boxCode: `${orderNumber}-BOX-${index + 1}`,
              qrPayload: randomBytes(32).toString('hex'),
              status: BoxStatus.PENDING,
              contents: [],
              isFragile: false,
            })),
          });

          const order = await transaction.order.findUniqueOrThrow({
            where: { id: createdOrder.id },
            select: bookingSelect,
          });

          return { order, estimate };
        },
      );

      return {
        orderNumber: order.orderNumber,
        customer: {
          name: order.customerName,
          phone: order.customerPhone,
        },
        order: {
          pickupAddress: order.pickupAddress,
          dropoffAddress: order.dropoffAddress,
          pickupFloor: order.pickupFloor,
          dropoffFloor: order.dropoffFloor,
          roomsCount: order.roomsCount,
          pickupLatitude: order.pickupLatitude,
          pickupLongitude: order.pickupLongitude,
          dropoffLatitude: order.dropoffLatitude,
          dropoffLongitude: order.dropoffLongitude,
          pickupScheduledAt: order.pickupScheduledAt,
          scheduledAt: order.scheduledAt,
        },
        boxesCount: order.boxesCount,
        services: estimate.services,
        pricing: {
          boxRentalPrice: estimate.boxRentalPrice,
          boxesCost: estimate.boxesCost,
          servicesTotal: order.servicesTotal,
          estimatedTotal: order.estimatedTotal,
        },
        moverDecision: order.moverDecision,
        executionStage: order.executionStage,
      };
    } catch (error) {
      this.throwIfPricingUnavailable(error);

      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
          throw new ConflictException(
            'A booking identifier conflicted. Please try again.',
          );
        }

        if (error.code === 'P2003') {
          throw new BadRequestException(
            'A booking reference is no longer available.',
          );
        }
      }

      throw error;
    }
  }

  async listMine(userId: string, query: QueryBookingsDto) {
    const where: Prisma.OrderWhereInput = { customerId: userId };
    if (query.stage) where.executionStage = query.stage;
    if (query.decision) where.moverDecision = query.decision;

    const [total, items] = await this.prisma.$transaction([
      this.prisma.order.count({ where }),
      this.prisma.order.findMany({
        where,
        select: bookingListSelect,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
    ]);

    return {
      items,
      meta: {
        total,
        page: query.page,
        limit: query.limit,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async findOneMine(id: string, userId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id, customerId: userId },
      select: bookingSelect,
    });
    if (!order) throw new NotFoundException('Booking not found.');
    return order;
  }

  /**
   * Live-tracking snapshot for the customer who owns the order. Returns 404
   * for unknown orders and for orders that belong to someone else.
   */
  async trackMine(orderNumber: string, userId: string) {
    const order = await this.prisma.order.findFirst({
      where: { orderNumber, customerId: userId },
      select: trackingViewSelect,
    });
    if (!order) throw new NotFoundException('Booking not found.');
    return buildTrackingView(order);
  }

  private throwIfPricingUnavailable(error: unknown): void {
    if (
      error instanceof NotFoundException &&
      error.message === 'Box rental pricing has not been configured.'
    ) {
      throw new ServiceUnavailableException('Pricing is currently unavailable');
    }
  }
}
