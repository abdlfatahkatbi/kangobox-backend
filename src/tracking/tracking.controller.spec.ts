import {
  INestApplication,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AllExceptionsFilter } from '../common/filters/http-exception.filter';
import { ResponseInterceptor } from '../common/interceptors/response.interceptor';
import { TrackingController } from './tracking.controller';
import { TrackingService } from './tracking.service';

describe('TrackingController (HTTP)', () => {
  let app: INestApplication<App>;

  const trackingService = {
    trackOrder: jest.fn(),
  };

  const orderNumber = 'KGB-62C97F1DB3E1C5525F11CE6F6096373F';

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [TrackingController],
      providers: [{ provide: TrackingService, useValue: trackingService }],
    }).compile();

    app = moduleRef.createNestApplication();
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
  });

  afterAll(async () => {
    await app.close();
  });

  it('allows unauthenticated customers to read only order status and stage', async () => {
    trackingService.trackOrder.mockResolvedValue({
      orderNumber,
      status: 'ACCEPTED',
      stage: 'PACKING',
    });

    const response = await request(app.getHttpServer())
      .get(`/api/v1/orders/track/${orderNumber}`)
      .expect(200);

    expect(response.body.data).toEqual({
      orderNumber,
      status: 'ACCEPTED',
      stage: 'PACKING',
    });
    expect(trackingService.trackOrder).toHaveBeenCalledWith(orderNumber);
  });

  it('returns not found for an unknown order number', async () => {
    trackingService.trackOrder.mockRejectedValue(
      new NotFoundException('Order not found.'),
    );

    const response = await request(app.getHttpServer())
      .get('/api/v1/orders/track/unknown-order')
      .expect(404);

    expect(response.body.data).toBeUndefined();
  });
});
