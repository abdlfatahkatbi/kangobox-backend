import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { UpdatePricingDto } from './dto/update-pricing.dto.js';

const DEFAULT_PRICING_ID = 'default';
const MAX_ESTIMATED_TOTAL = new Prisma.Decimal('99999999.99');

type PricingDb = Prisma.TransactionClient | PrismaService;

export interface EstimateServiceInput {
  serviceId: string;
  quantity: number;
}

export interface ServiceEstimate {
  serviceId: string;
  serviceName: string;
  quantity: number;
  unitPrice: Prisma.Decimal;
  total: Prisma.Decimal;
}

export interface PricingEstimate {
  boxRentalPrice: Prisma.Decimal;
  boxesCost: Prisma.Decimal;
  servicesTotal: Prisma.Decimal;
  estimatedTotal: Prisma.Decimal;
  services: ServiceEstimate[];
}

@Injectable()
export class PricingService {
  constructor(private readonly prisma: PrismaService) {}

  async getPricing(db: PricingDb = this.prisma) {
    const pricing = await db.pricingConfig.findUnique({
      where: { id: DEFAULT_PRICING_ID },
    });

    if (!pricing) {
      throw new NotFoundException('Box rental pricing has not been configured.');
    }

    return pricing;
  }

  updatePricing(dto: UpdatePricingDto) {
    const boxRentalPrice = new Prisma.Decimal(dto.boxRentalPrice);

    return this.prisma.pricingConfig.upsert({
      where: { id: DEFAULT_PRICING_ID },
      create: {
        id: DEFAULT_PRICING_ID,
        boxRentalPrice,
      },
      update: { boxRentalPrice },
    });
  }

  async calculateEstimate(
    boxesCount: number,
    services: readonly EstimateServiceInput[] = [],
    db: PricingDb = this.prisma,
  ): Promise<PricingEstimate> {
    if (!Number.isSafeInteger(boxesCount) || boxesCount <= 0) {
      throw new BadRequestException('boxesCount must be a positive integer.');
    }

    if (!Array.isArray(services)) {
      throw new BadRequestException('services must be an array.');
    }

    const requestedServices: EstimateServiceInput[] = [];
    const requestedServiceIds = new Set<string>();

    for (const service of services) {
      if (
        !service ||
        typeof service.serviceId !== 'string' ||
        service.serviceId.trim().length === 0
      ) {
        throw new BadRequestException('Each service must include a serviceId.');
      }

      if (!Number.isSafeInteger(service.quantity) || service.quantity <= 0) {
        throw new BadRequestException(
          'Each service quantity must be a positive integer.',
        );
      }

      const serviceId = service.serviceId.trim();
      if (requestedServiceIds.has(serviceId)) {
        throw new BadRequestException(
          'A service may only appear once in an estimate.',
        );
      }

      requestedServiceIds.add(serviceId);
      requestedServices.push({ serviceId, quantity: service.quantity });
    }

    const pricing = await this.getPricing(db);
    const serviceRecords = requestedServiceIds.size
      ? await db.service.findMany({
          where: { id: { in: [...requestedServiceIds] } },
          select: { id: true, name: true, price: true, isActive: true },
        })
      : [];
    const serviceById = new Map(
      serviceRecords.map((service) => [service.id, service]),
    );

    for (const serviceId of requestedServiceIds) {
      const service = serviceById.get(serviceId);
      if (!service) {
        throw new NotFoundException(`Service ${serviceId} was not found.`);
      }
      if (!service.isActive) {
        throw new BadRequestException(`Service ${serviceId} is inactive.`);
      }
    }

    let servicesTotal = new Prisma.Decimal(0);
    const serviceEstimates = requestedServices.map((requestedService) => {
      const service = serviceById.get(requestedService.serviceId);
      if (!service) {
        throw new NotFoundException(
          `Service ${requestedService.serviceId} was not found.`,
        );
      }

      const total = service.price.mul(requestedService.quantity);
      servicesTotal = servicesTotal.add(total);

      return {
        serviceId: service.id,
        serviceName: service.name,
        quantity: requestedService.quantity,
        unitPrice: service.price,
        total,
      };
    });

    const boxRentalPrice = pricing.boxRentalPrice;
    const boxesCost = boxRentalPrice.mul(boxesCount);
    const estimatedTotal = boxesCost.add(servicesTotal);

    if (
      boxesCost.gt(MAX_ESTIMATED_TOTAL) ||
      servicesTotal.gt(MAX_ESTIMATED_TOTAL) ||
      estimatedTotal.gt(MAX_ESTIMATED_TOTAL)
    ) {
      throw new BadRequestException('Estimated total is too large.');
    }

    return {
      boxRentalPrice,
      boxesCost,
      servicesTotal,
      estimatedTotal,
      services: serviceEstimates,
    };
  }
}
