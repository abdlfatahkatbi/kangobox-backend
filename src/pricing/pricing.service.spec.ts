import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PricingService } from './pricing.service';

describe('PricingService', () => {
  const prisma = {
    pricingConfig: {
      findUnique: jest.fn(),
    },
    service: {
      findMany: jest.fn(),
    },
  };
  let service: PricingService;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.pricingConfig.findUnique.mockResolvedValue({
      id: 'default',
      boxRentalPrice: new Prisma.Decimal('10.00'),
    });
    prisma.service.findMany.mockResolvedValue([
      {
        id: 'service-1',
        name: 'Packing',
        price: new Prisma.Decimal('12.50'),
        isActive: true,
      },
    ]);
    service = new PricingService(prisma as unknown as PrismaService);
  });

  it('calculates box rental plus selected service prices from database values', async () => {
    const estimate = await service.calculateEstimate(3, [
      { serviceId: 'service-1', quantity: 2 },
    ]);

    expect(estimate.boxRentalPrice.toFixed(2)).toBe('10.00');
    expect(estimate.boxesCost.toFixed(2)).toBe('30.00');
    expect(estimate.servicesTotal.toFixed(2)).toBe('25.00');
    expect(estimate.estimatedTotal.toFixed(2)).toBe('55.00');
    expect(estimate.services[0].unitPrice.toFixed(2)).toBe('12.50');
    expect(prisma.pricingConfig.findUnique).toHaveBeenCalledWith({
      where: { id: 'default' },
    });
  });

  it('rejects invalid counts and duplicate service entries', async () => {
    await expect(service.calculateEstimate(0)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      service.calculateEstimate(1, [
        { serviceId: 'service-1', quantity: 1 },
        { serviceId: 'service-1', quantity: 1 },
      ]),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
