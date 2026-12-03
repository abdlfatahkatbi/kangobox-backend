import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ExecutionStage, MoverDecision } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TrackingService } from './tracking.service';

describe('TrackingService', () => {
  let service: TrackingService;

  const prisma = {
    order: {
      findUnique: jest.fn(),
    },
  };

  const orderNumber = 'KGB-62C97F1DB3E1C5525F11CE6F6096373F';

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TrackingService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get(TrackingService);
  });

  it('returns only the approved public status and stage fields', async () => {
    prisma.order.findUnique.mockResolvedValue({
      orderNumber,
      moverDecision: MoverDecision.ACCEPTED,
      executionStage: ExecutionStage.PACKING,
    });

    await expect(service.trackOrder(orderNumber)).resolves.toEqual({
      orderNumber,
      status: MoverDecision.ACCEPTED,
      stage: ExecutionStage.PACKING,
    });

    expect(prisma.order.findUnique).toHaveBeenCalledWith({
      where: { orderNumber },
      select: {
        orderNumber: true,
        moverDecision: true,
        executionStage: true,
      },
    });
  });

  it('does not expose whether an unknown order number has other matching data', async () => {
    prisma.order.findUnique.mockResolvedValue(null);

    await expect(service.trackOrder('unknown-order')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.order.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { orderNumber: 'unknown-order' } }),
    );
  });
});
