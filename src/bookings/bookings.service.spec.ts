import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  BoxStatus,
  ExecutionStage,
  MoverDecision,
  Prisma,
} from '@prisma/client';
import { PricingService } from '../pricing/pricing.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { EstimateBookingDto } from './dto/estimate-booking.dto';
import { BookingsService } from './bookings.service';

describe('BookingsService', () => {
  let service: BookingsService;

  const orderId = 'order-id';
  const serviceId = '550e8400-e29b-41d4-a716-446655440000';
  const estimate = {
    boxRentalPrice: new Prisma.Decimal('10.00'),
    boxesCost: new Prisma.Decimal('30.00'),
    servicesTotal: new Prisma.Decimal('40.00'),
    estimatedTotal: new Prisma.Decimal('70.00'),
    services: [
      {
        serviceId,
        serviceName: 'Packing',
        quantity: 2,
        unitPrice: new Prisma.Decimal('20.00'),
        total: new Prisma.Decimal('40.00'),
      },
    ],
  };

  const order = {
    orderNumber: 'KGB-TEST',
    customerName: 'Ahmad Al-Ali',
    customerPhone: '+963912345678',
    pickupAddress: '12 Example Street',
    dropoffAddress: '34 Sample Avenue',
    pickupFloor: null,
    dropoffFloor: null,
    roomsCount: null,
    boxesCount: 3,
    pickupScheduledAt: null,
    scheduledAt: new Date('2026-12-12T08:00:00.000Z'),
    moverDecision: MoverDecision.PENDING,
    executionStage: ExecutionStage.NOT_STARTED,
    boxRentalPrice: estimate.boxRentalPrice,
    servicesTotal: estimate.servicesTotal,
    estimatedTotal: estimate.estimatedTotal,
  };

  const transaction = {
    order: {
      create: jest.fn(),
      findUniqueOrThrow: jest.fn(),
    },
    orderService: {
      createMany: jest.fn(),
    },
    orderBox: {
      createMany: jest.fn(),
    },
  };
  const createWriteMethods = () => ({
    create: jest.fn(),
    createMany: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
    upsert: jest.fn(),
    delete: jest.fn(),
    deleteMany: jest.fn(),
  });
  const prisma = {
    $transaction: jest.fn(),
    pricingConfig: createWriteMethods(),
    service: createWriteMethods(),
    order: { ...createWriteMethods(), findFirst: jest.fn() },
    orderService: createWriteMethods(),
    orderBox: createWriteMethods(),
  };
  const pricingService = {
    calculateEstimate: jest.fn(),
  };

  const bookingDto: CreateBookingDto = {
    customerName: 'Ahmad Al-Ali',
    customerPhone: '+963912345678',
    pickupAddress: '12 Example Street',
    dropoffAddress: '34 Sample Avenue',
    boxesCount: 3,
    pickupScheduledAt: '2026-12-11T08:00:00.000Z',
    scheduledAt: '2026-12-12T08:00:00.000Z',
    services: [{ serviceId, quantity: 2 }],
  };
  const estimateDto: EstimateBookingDto = {
    boxesCount: 5,
    services: [{ serviceId, quantity: 2 }],
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation(
      (callback: (tx: typeof transaction) => Promise<unknown>) =>
        callback(transaction),
    );
    pricingService.calculateEstimate.mockResolvedValue(estimate);
    transaction.order.create.mockResolvedValue({ id: orderId });
    transaction.orderService.createMany.mockResolvedValue({ count: 1 });
    transaction.orderBox.createMany.mockResolvedValue({ count: 3 });
    transaction.order.findUniqueOrThrow.mockResolvedValue(order);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BookingsService,
        { provide: PrismaService, useValue: prisma },
        { provide: PricingService, useValue: pricingService },
      ],
    }).compile();

    service = module.get(BookingsService);
  });

  it('creates a customer booking with price snapshots, services, and unique boxes', async () => {
    const customerId = 'authenticated-customer';
    const result = await service.create(bookingDto, customerId);

    expect(pricingService.calculateEstimate).toHaveBeenCalledWith(
      bookingDto.boxesCount,
      bookingDto.services,
      transaction,
    );
    expect(transaction.order.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          customerId,
          boxRentalPrice: estimate.boxRentalPrice,
          servicesTotal: estimate.servicesTotal,
          estimatedTotal: estimate.estimatedTotal,
          pickupScheduledAt: new Date(bookingDto.pickupScheduledAt!),
          scheduledAt: new Date(bookingDto.scheduledAt),
        }),
        select: { id: true },
      }),
    );
    expect(transaction.orderService.createMany).toHaveBeenCalledWith({
      data: [
        {
          orderId,
          serviceId,
          quantity: 2,
          unitPrice: estimate.services[0].unitPrice,
        },
      ],
    });

    const boxData = transaction.orderBox.createMany.mock.calls[0][0].data;
    expect(boxData).toHaveLength(bookingDto.boxesCount);
    expect(
      new Set(boxData.map((box: { boxCode: string }) => box.boxCode)).size,
    ).toBe(bookingDto.boxesCount);
    expect(
      new Set(boxData.map((box: { qrPayload: string }) => box.qrPayload)).size,
    ).toBe(bookingDto.boxesCount);
    expect(
      boxData.every(
        (box: {
          boxCode: string;
          qrPayload: string;
          status: BoxStatus;
          contents: unknown[];
          isFragile: boolean;
        }) =>
          box.boxCode.startsWith('KGB-') &&
          /^[0-9a-f]{64}$/.test(box.qrPayload) &&
          box.status === BoxStatus.PENDING &&
          box.contents.length === 0 &&
          box.isFragile === false,
      ),
    ).toBe(true);

    expect(result.orderNumber).toBe(order.orderNumber);
    expect(result.customer).toEqual({
      name: order.customerName,
      phone: order.customerPhone,
    });
    expect(result.pricing.estimatedTotal).toBe(order.estimatedTotal);
    expect(result).not.toHaveProperty('qrPayload');
  });

  it('returns the estimate fields and service details from PricingService', async () => {
    const pricingEstimate = {
      boxRentalPrice: new Prisma.Decimal('10.00'),
      boxesCost: new Prisma.Decimal('50.00'),
      servicesTotal: new Prisma.Decimal('40.00'),
      estimatedTotal: new Prisma.Decimal('90.00'),
      services: [
        {
          ...estimate.services[0],
          id: 'internal-service-record-id',
        },
      ],
    };
    pricingService.calculateEstimate.mockResolvedValueOnce(pricingEstimate);

    const result = await service.estimate(estimateDto);

    expect(pricingService.calculateEstimate).toHaveBeenCalledTimes(1);
    expect(pricingService.calculateEstimate).toHaveBeenCalledWith(
      5,
      estimateDto.services,
    );
    expect(result).toEqual({
      boxRentalPrice: '10.00',
      boxesCost: '50.00',
      servicesTotal: '40.00',
      estimatedTotal: '90.00',
      services: [
        {
          serviceId,
          serviceName: 'Packing',
          quantity: 2,
          unitPrice: '20.00',
          total: '40.00',
        },
      ],
    });
  });

  it('passes an empty services array when the estimate omits services', async () => {
    await service.estimate({ boxesCount: 5 });

    expect(pricingService.calculateEstimate).toHaveBeenCalledWith(5, []);
  });

  it('converts only the missing-pricing error to ServiceUnavailableException', async () => {
    pricingService.calculateEstimate.mockRejectedValueOnce(
      new NotFoundException('Box rental pricing has not been configured.'),
    );

    const result = service.estimate({ boxesCount: 5 });

    await expect(result).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(result).rejects.toMatchObject({
      status: 503,
      message: 'Pricing is currently unavailable',
    });
  });

  it('returns 503 without creating order data when pricing is not configured', async () => {
    pricingService.calculateEstimate.mockRejectedValueOnce(
      new NotFoundException('Box rental pricing has not been configured.'),
    );

    await expect(
      service.create(bookingDto, 'authenticated-customer'),
    ).rejects.toMatchObject({
      status: 503,
      message: 'Pricing is currently unavailable',
    });

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(transaction.order.create).not.toHaveBeenCalled();
    expect(transaction.orderService.createMany).not.toHaveBeenCalled();
    expect(transaction.orderBox.createMany).not.toHaveBeenCalled();
  });

  it('rethrows other PricingService errors unchanged', async () => {
    const error = new BadRequestException('Service is inactive.');
    pricingService.calculateEstimate.mockRejectedValueOnce(error);

    await expect(service.estimate({ boxesCount: 5 })).rejects.toBe(error);
  });

  it('does not perform database writes or start a transaction for estimates', async () => {
    await service.estimate(estimateDto);

    expect(prisma.$transaction).not.toHaveBeenCalled();
    for (const model of [
      prisma.pricingConfig,
      prisma.service,
      prisma.order,
      prisma.orderService,
      prisma.orderBox,
    ]) {
      for (const write of Object.values(model)) {
        expect(write).not.toHaveBeenCalled();
      }
    }
  });

  it('creates an authenticated customer booking and skips empty service writes', async () => {
    const dto = Object.assign({}, bookingDto, { services: [] });
    pricingService.calculateEstimate.mockResolvedValueOnce({
      ...estimate,
      servicesTotal: new Prisma.Decimal(0),
      estimatedTotal: estimate.boxesCost,
      services: [],
    });

    await service.create(dto, 'authenticated-customer');

    expect(transaction.order.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          customerId: 'authenticated-customer',
        }),
      }),
    );
    expect(transaction.orderService.createMany).not.toHaveBeenCalled();
  });

  it('refuses to create an order without a customer identity', async () => {
    await expect(service.create(bookingDto, '')).rejects.toBeInstanceOf(
      BadRequestException,
    );

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('maps unique identifier conflicts without exposing database details', async () => {
    prisma.$transaction.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('unique constraint details', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );

    await expect(
      service.create(bookingDto, 'customer-id'),
    ).rejects.toMatchObject({
      status: 409,
      message: 'A booking identifier conflicted. Please try again.',
    });
  });

  it('propagates a box creation failure from the encompassing transaction', async () => {
    transaction.orderBox.createMany.mockRejectedValue(
      new Error('box insert failed'),
    );

    await expect(service.create(bookingDto, 'customer-id')).rejects.toThrow(
      'box insert failed',
    );

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(transaction.order.create).toHaveBeenCalledTimes(1);
    expect(transaction.orderService.createMany).toHaveBeenCalledTimes(1);
    expect(transaction.order.findUniqueOrThrow).not.toHaveBeenCalled();
  });

  it('stores the pickup and dropoff coordinates sent with the booking', async () => {
    await service.create(
      Object.assign({}, bookingDto, {
        pickupLatitude: 36.1955,
        pickupLongitude: 37.1315,
        dropoffLatitude: 36.2085,
        dropoffLongitude: 37.1475,
      }),
      'authenticated-customer',
    );

    expect(transaction.order.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          pickupLatitude: 36.1955,
          pickupLongitude: 37.1315,
          dropoffLatitude: 36.2085,
          dropoffLongitude: 37.1475,
        }),
      }),
    );
  });

  it('stores null coordinates when the booking does not send any', async () => {
    await service.create(bookingDto, 'authenticated-customer');

    expect(transaction.order.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          pickupLatitude: null,
          pickupLongitude: null,
          dropoffLatitude: null,
          dropoffLongitude: null,
        }),
      }),
    );
  });

  describe('trackMine', () => {
    const trackedOrder = {
      orderNumber: 'KGB-1',
      executionStage: 'ON_THE_WAY',
      pickupLatitude: 36.1955,
      pickupLongitude: 37.1315,
      dropoffLatitude: 36.2085,
      dropoffLongitude: 37.1475,
      moverLatitude: 36.2,
      moverLongitude: 37.14,
      moverLocationUpdatedAt: new Date('2026-12-08T10:00:00.000Z'),
    };

    it('returns the tracking snapshot of an order owned by the customer', async () => {
      prisma.order.findFirst.mockResolvedValue(trackedOrder);

      await expect(service.trackMine('KGB-1', 'customer-a')).resolves.toEqual({
        orderNumber: 'KGB-1',
        executionStage: 'ON_THE_WAY',
        pickup: { latitude: 36.1955, longitude: 37.1315 },
        dropoff: { latitude: 36.2085, longitude: 37.1475 },
        moverLocation: {
          latitude: 36.2,
          longitude: 37.14,
          updatedAt: '2026-12-08T10:00:00.000Z',
        },
      });
      expect(prisma.order.findFirst).toHaveBeenCalledWith({
        where: { orderNumber: 'KGB-1', customerId: 'customer-a' },
        select: expect.any(Object),
      });
    });

    it('returns not found for unknown orders and for other customers', async () => {
      prisma.order.findFirst.mockResolvedValue(null);

      await expect(
        service.trackMine('KGB-1', 'someone-else'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
