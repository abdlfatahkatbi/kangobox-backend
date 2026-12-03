import {
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { UserRole } from '@prisma/client';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AllExceptionsFilter } from '../common/filters/http-exception.filter';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { ResponseInterceptor } from '../common/interceptors/response.interceptor';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';

describe('OrdersController (HTTP)', () => {
  let app: INestApplication<App>;

  const ordersService = {
    listOrders: jest.fn(),
    getOrderById: jest.fn(),
    assignMover: jest.fn(),
    overrideOrderStage: jest.fn(),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [OrdersController],
      providers: [
        { provide: OrdersService, useValue: ordersService },
        RolesGuard,
        Reflector,
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: {
          switchToHttp: () => {
            getRequest: () => Request & {
              user?: { id: string; role: UserRole };
            };
          };
        }) => {
          const req = context.switchToHttp().getRequest();
          const authorization = req.headers.authorization;

          if (!authorization?.startsWith('Bearer ')) {
            throw new UnauthorizedException();
          }

          req.user = {
            id: 'admin-1',
            role:
              authorization === 'Bearer admin-token'
                ? UserRole.ADMIN
                : UserRole.MOVER,
          };
          return true;
        },
      })
      .compile();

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

  it('lists orders with transformed query parameters', async () => {
    ordersService.listOrders.mockResolvedValue({
      items: [],
      pagination: { page: 2, limit: 10, total: 0, totalPages: 0 },
    });

    await request(app.getHttpServer())
      .get('/api/v1/admin/orders?page=2&limit=10&orderNumber=KG-100')
      .set('Authorization', 'Bearer admin-token')
      .expect(200);

    expect(ordersService.listOrders).toHaveBeenCalledWith(
      expect.objectContaining({
        page: 2,
        limit: 10,
        orderNumber: 'KG-100',
      }),
    );
  });

  it('gets an order by UUID', async () => {
    const orderId = '838cbdd4-806a-442b-b3e6-fdf02f1d0df1';
    ordersService.getOrderById.mockResolvedValue({ id: orderId });

    await request(app.getHttpServer())
      .get(`/api/v1/admin/orders/${orderId}`)
      .set('Authorization', 'Bearer admin-token')
      .expect(200);

    expect(ordersService.getOrderById).toHaveBeenCalledWith(orderId);
  });

  it('assigns a mover from the admin route', async () => {
    const orderId = '838cbdd4-806a-442b-b3e6-fdf02f1d0df1';
    const moverId = '9b03a836-8d75-4bbc-8ac7-8cb638e3c04b';
    ordersService.assignMover.mockResolvedValue({ id: orderId, moverId });

    await request(app.getHttpServer())
      .patch(`/api/v1/admin/orders/${orderId}/assign-mover`)
      .set('Authorization', 'Bearer admin-token')
      .send({ moverId })
      .expect(200);

    expect(ordersService.assignMover).toHaveBeenCalledWith(orderId, {
      moverId,
    });
  });

  it('corrects an order stage from the admin route', async () => {
    const orderId = '838cbdd4-806a-442b-b3e6-fdf02f1d0df1';
    ordersService.overrideOrderStage.mockResolvedValue({
      id: orderId,
      executionStage: 'PACKING',
    });

    await request(app.getHttpServer())
      .patch(`/api/v1/admin/orders/${orderId}/stage`)
      .set('Authorization', 'Bearer admin-token')
      .send({ stage: 'PACKING', reason: 'Correcting an incorrect entry' })
      .expect(200);

    expect(ordersService.overrideOrderStage).toHaveBeenCalledWith(
      orderId,
      'admin-1',
      { stage: 'PACKING', reason: 'Correcting an incorrect entry' },
    );
  });

  it('rejects unauthenticated requests', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/admin/orders')
      .expect(401);

    expect(response.body.success).toBe(false);
  });

  it('forbids authenticated non-admin users', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/admin/orders')
      .set('Authorization', 'Bearer mover-token')
      .expect(403);

    expect(ordersService.listOrders).not.toHaveBeenCalled();
  });

  it('rejects invalid order IDs and mover IDs', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/admin/orders/not-a-uuid')
      .set('Authorization', 'Bearer admin-token')
      .expect(400);

    await request(app.getHttpServer())
      .patch('/api/v1/admin/orders/838cbdd4-806a-442b-b3e6-fdf02f1d0df1/assign-mover')
      .set('Authorization', 'Bearer admin-token')
      .send({ moverId: 'not-a-uuid' })
      .expect(400);

    await request(app.getHttpServer())
      .patch('/api/v1/admin/orders/838cbdd4-806a-442b-b3e6-fdf02f1d0df1/stage')
      .set('Authorization', 'Bearer admin-token')
      .send({ stage: 'PACKING', reason: '   ' })
      .expect(400);

    expect(ordersService.getOrderById).not.toHaveBeenCalled();
    expect(ordersService.assignMover).not.toHaveBeenCalled();
    expect(ordersService.overrideOrderStage).not.toHaveBeenCalled();
  });

  it('rejects invalid filters and unknown query fields', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/admin/orders?page=0')
      .set('Authorization', 'Bearer admin-token')
      .expect(400);

    await request(app.getHttpServer())
      .get('/api/v1/admin/orders?unexpected=value')
      .set('Authorization', 'Bearer admin-token')
      .expect(400);

    expect(ordersService.listOrders).not.toHaveBeenCalled();
  });
});
