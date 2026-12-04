import {
  INestApplication,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import request from 'supertest';
import { App } from 'supertest/types';
import { BookingsController } from '../src/bookings/bookings.controller';
import { BookingsService } from '../src/bookings/bookings.service';
import { AllExceptionsFilter } from '../src/common/filters/http-exception.filter';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard';
import { RolesGuard } from '../src/common/guards/roles.guard';
import { ResponseInterceptor } from '../src/common/interceptors/response.interceptor';
import { PricingService } from '../src/pricing/pricing.service';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  MAX_BOXES,
  MAX_SERVICES,
} from '../src/bookings/dto/estimate-booking.dto';

jest.mock('../src/pricing/pricing.service', () => ({
  PricingService: class PricingService {},
}));

const WRITE_METHODS = [
  'create',
  'createMany',
  'update',
  'updateMany',
  'upsert',
  'delete',
  'deleteMany',
] as const;

const createMockModel = () =>
  Object.fromEntries(WRITE_METHODS.map((method) => [method, jest.fn()]));

describe('Bookings endpoints (e2e)', () => {
  let app: INestApplication<App>;

  const prismaMock = {
    $transaction: jest.fn(),
    pricingConfig: createMockModel(),
    service: createMockModel(),
    order: createMockModel(),
    orderService: createMockModel(),
    orderBox: createMockModel(),
    userSession: { findUnique: jest.fn() },
  };
  const pricingServiceMock = {
    calculateEstimate: jest.fn<PricingService['calculateEstimate']>(),
  };

  const serviceId = '550e8400-e29b-41d4-a716-446655440000';
  const validBooking = {
    customerName: 'Ahmad Al-Ali',
    customerPhone: '+963912345678',
    pickupAddress: '12 Example Street',
    dropoffAddress: '34 Sample Avenue',
    boxesCount: 2,
    scheduledAt: '2026-12-12T08:00:00.000Z',
  };
  const estimate = {
    boxRentalPrice: new Prisma.Decimal('10.00'),
    boxesCost: new Prisma.Decimal('50.00'),
    servicesTotal: new Prisma.Decimal('25.00'),
    estimatedTotal: new Prisma.Decimal('75.00'),
    services: [
      {
        serviceId,
        serviceName: 'Packing Service',
        quantity: 2,
        unitPrice: new Prisma.Decimal('12.50'),
        total: new Prisma.Decimal('25.00'),
      },
    ],
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [BookingsController],
      providers: [
        BookingsService,
        JwtAuthGuard,
        RolesGuard,
        { provide: PrismaService, useValue: prismaMock },
        { provide: PricingService, useValue: pricingServiceMock },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalInterceptors(new ResponseInterceptor());
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    pricingServiceMock.calculateEstimate.mockResolvedValue(estimate);
  });

  afterAll(async () => {
    await app.close();
  });

  const postEstimate = (body: object) =>
    request(app.getHttpServer()).post('/api/v1/bookings/estimate').send(body);
  const postBooking = (body: object) =>
    request(app.getHttpServer()).post('/api/v1/bookings').send(body);

  it('allows an unauthenticated visitor to get a successful estimate', async () => {
    const response = await postEstimate({
      boxesCount: 5,
      services: [{ serviceId, quantity: 2 }],
    }).expect(200);

    expect(response.body.data).toEqual({
      boxRentalPrice: '10.00',
      boxesCost: '50.00',
      servicesTotal: '25.00',
      estimatedTotal: '75.00',
      services: [
        {
          serviceId,
          serviceName: 'Packing Service',
          quantity: 2,
          unitPrice: '12.50',
          total: '25.00',
        },
      ],
    });
  });

  it.each([0, -1, MAX_BOXES + 1, 'not-a-number'])(
    'rejects invalid boxesCount %s',
    async (boxesCount) => {
      await postEstimate({ boxesCount }).expect(400);
      expect(pricingServiceMock.calculateEstimate).not.toHaveBeenCalled();
    },
  );

  it('rejects create bookings above the shared box and service limits before pricing or writes', async () => {
    const tooManyServices = Array.from(
      { length: MAX_SERVICES + 1 },
      (_, index) => ({
        serviceId: `550e8400-e29b-41d4-a716-${index
          .toString()
          .padStart(12, '0')}`,
        quantity: 1,
      }),
    );

    await postBooking({
      ...validBooking,
      boxesCount: MAX_BOXES + 1,
    }).expect(400);
    await postBooking({
      ...validBooking,
      services: tooManyServices,
    }).expect(400);

    expect(pricingServiceMock.calculateEstimate).not.toHaveBeenCalled();
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
    for (const model of [
      prismaMock.order,
      prismaMock.orderService,
      prismaMock.orderBox,
    ]) {
      for (const write of Object.values(model)) {
        expect(write).not.toHaveBeenCalled();
      }
    }
  });

  it('rejects invalid service IDs, quantities, duplicates, and too many services', async () => {
    const invalidRequests = [
      { boxesCount: 1, services: [{ serviceId: 'invalid', quantity: 1 }] },
      { boxesCount: 1, services: [{ serviceId, quantity: 0 }] },
      { boxesCount: 1, services: [{ serviceId, quantity: -1 }] },
      { boxesCount: 1, services: [{ serviceId, quantity: 1.5 }] },
      {
        boxesCount: 1,
        services: [
          { serviceId, quantity: 1 },
          { serviceId, quantity: 2 },
        ],
      },
      {
        boxesCount: 1,
        services: Array.from({ length: MAX_SERVICES + 1 }, (_, index) => ({
          serviceId: `550e8400-e29b-41d4-a716-${index
            .toString()
            .padStart(12, '0')}`,
          quantity: 1,
        })),
      },
    ];

    for (const invalidRequest of invalidRequests) {
      await postEstimate(invalidRequest).expect(400);
    }

    expect(pricingServiceMock.calculateEstimate).not.toHaveBeenCalled();
  });

  it('rejects customer IDs and client-provided totals as extra fields', async () => {
    await postEstimate({
      boxesCount: 5,
      customerId: 'some-id',
      estimatedTotal: 100,
    }).expect(400);
  });

  it('accepts omitted services and an empty services array', async () => {
    await postEstimate({ boxesCount: 2 }).expect(200);
    expect(pricingServiceMock.calculateEstimate).toHaveBeenLastCalledWith(
      2,
      [],
    );

    await postEstimate({ boxesCount: 2, services: [] }).expect(200);
    expect(pricingServiceMock.calculateEstimate).toHaveBeenLastCalledWith(
      2,
      [],
    );
  });

  it('returns 503 with a safe message if box rental pricing is not configured', async () => {
    pricingServiceMock.calculateEstimate.mockRejectedValueOnce(
      new NotFoundException('Box rental pricing has not been configured.'),
    );

    const response = await postEstimate({ boxesCount: 2 }).expect(503);

    expect(response.body.message).toBe('Pricing is currently unavailable');
  });

  it('does not perform database writes while estimating', async () => {
    await postEstimate({ boxesCount: 2 }).expect(200);

    expect(prismaMock.$transaction).not.toHaveBeenCalled();
    for (const model of [
      prismaMock.pricingConfig,
      prismaMock.service,
      prismaMock.order,
      prismaMock.orderService,
      prismaMock.orderBox,
    ]) {
      for (const write of Object.values(model)) {
        expect(write).not.toHaveBeenCalled();
      }
    }
  });
});
