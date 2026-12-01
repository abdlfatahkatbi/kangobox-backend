import {
  INestApplication,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import request from 'supertest';
import { App } from 'supertest/types';
import { AllExceptionsFilter } from '../common/filters/http-exception.filter';
import { ResponseInterceptor } from '../common/interceptors/response.interceptor';
import { PricingService } from '../pricing/pricing.service';
import { PrismaService } from '../prisma/prisma.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { BookingsController } from './bookings.controller';
import { BookingsService } from './bookings.service';
import { MAX_BOXES } from './dto/estimate-booking.dto';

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

describe('Bookings estimate endpoint', () => {
  let app: INestApplication<App>;

  const prisma = {
    $transaction: jest.fn(),
    pricingConfig: createMockModel(),
    service: createMockModel(),
    order: createMockModel(),
    orderService: createMockModel(),
    orderBox: createMockModel(),
  };
  const pricingService = {
    calculateEstimate: jest.fn(),
  };

  const serviceId = '550e8400-e29b-41d4-a716-446655440000';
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
  const validRequest = {
    boxesCount: 5,
    services: [{ serviceId, quantity: 2 }],
  };

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [BookingsController],
      providers: [
        BookingsService,
        JwtAuthGuard,
        RolesGuard,
        { provide: PrismaService, useValue: prisma },
        { provide: PricingService, useValue: pricingService },
      ],
    }).compile();

    app = module.createNestApplication();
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
    pricingService.calculateEstimate.mockResolvedValue(estimate);
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns a cost estimate publicly without a token', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/bookings/estimate')
      .send(validRequest)
      .expect(200);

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
    expect(pricingService.calculateEstimate).toHaveBeenCalledWith(
      5,
      validRequest.services,
    );
  });

  it.each([0, -1, '5', MAX_BOXES + 1])(
    'returns 400 for invalid boxesCount %s',
    async (boxesCount) => {
      await request(app.getHttpServer())
        .post('/api/v1/bookings/estimate')
        .send({ boxesCount })
        .expect(400);

      expect(pricingService.calculateEstimate).not.toHaveBeenCalled();
    },
  );

  it('rejects extra fields and invalid service data with 400', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/bookings/estimate')
      .send({ ...validRequest, customerId: 'customer-id', estimatedTotal: 100 })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/bookings/estimate')
      .send({
        boxesCount: 5,
        services: [{ serviceId: 'not-a-uuid', quantity: 0 }],
      })
      .expect(400);
  });

  it('returns 503 with a visitor-safe message when pricing is not configured', async () => {
    pricingService.calculateEstimate.mockRejectedValueOnce(
      new NotFoundException('Box rental pricing has not been configured.'),
    );

    const response = await request(app.getHttpServer())
      .post('/api/v1/bookings/estimate')
      .send({ boxesCount: 2 })
      .expect(503);

    expect(response.body.message).toBe('Pricing is currently unavailable');
  });

  it('does not execute any database write or transaction method', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/bookings/estimate')
      .send({ boxesCount: 2 })
      .expect(200);

    expect(prisma.$transaction).not.toHaveBeenCalled();
    for (const model of [
      prisma.pricingConfig,
      prisma.service,
      prisma.order,
      prisma.orderService,
      prisma.orderBox,
    ]) {
      for (const method of Object.values(model)) {
        expect(method).not.toHaveBeenCalled();
      }
    }
  });

  it('does not advertise bearer authentication for estimate in Swagger', () => {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().addBearerAuth().build(),
      { ignoreGlobalPrefix: true },
    );

    expect(
      document.paths['/bookings/estimate']?.post?.security,
    ).toBeUndefined();
    expect(document.paths['/bookings']?.post?.security).toEqual([
      { bearer: [] },
    ]);
  });
});
