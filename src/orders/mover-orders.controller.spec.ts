import {
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { MoverDecision, UserRole } from '@prisma/client';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AllExceptionsFilter } from '../common/filters/http-exception.filter';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { ResponseInterceptor } from '../common/interceptors/response.interceptor';
import { MoverOrdersController } from './mover-orders.controller';
import { OrdersService } from './orders.service';

describe('MoverOrdersController (HTTP)', () => {
  let app: INestApplication<App>;

  const ordersService = {
    listMoverOrders: jest.fn(),
    decideMoverOrder: jest.fn(),
    updateMoverOrderStage: jest.fn(),
    updateMoverLocation: jest.fn(),
  };

  const moverId = '9b03a836-8d75-4bbc-8ac7-8cb638e3c04b';
  const orderId = '838cbdd4-806a-442b-b3e6-fdf02f1d0df1';

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [MoverOrdersController],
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
            getRequest: () => Request & { user?: { id: string; role: UserRole } };
          };
        }) => {
          const req = context.switchToHttp().getRequest();
          const authorization = req.headers.authorization;

          if (!authorization?.startsWith('Bearer ')) {
            throw new UnauthorizedException();
          }

          req.user = {
            id: moverId,
            role:
              authorization === 'Bearer mover-token'
                ? UserRole.MOVER
                : UserRole.ADMIN,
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

  it('lists orders using the authenticated mover ID, not a client-supplied ID', async () => {
    ordersService.listMoverOrders.mockResolvedValue({
      items: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
    });

    await request(app.getHttpServer())
      .get('/api/v1/mover/orders?page=1&limit=20')
      .set('Authorization', 'Bearer mover-token')
      .expect(200);

    expect(ordersService.listMoverOrders).toHaveBeenCalledWith(
      moverId,
      expect.objectContaining({ page: 1, limit: 20 }),
    );
  });

  it('accepts an assigned order through the mover route', async () => {
    ordersService.decideMoverOrder.mockResolvedValue({
      id: orderId,
      moverDecision: MoverDecision.ACCEPTED,
    });

    await request(app.getHttpServer())
      .post(`/api/v1/mover/orders/${orderId}/decision`)
      .set('Authorization', 'Bearer mover-token')
      .send({ decision: MoverDecision.ACCEPTED })
      .expect(201);

    expect(ordersService.decideMoverOrder).toHaveBeenCalledWith(orderId, moverId, {
      decision: MoverDecision.ACCEPTED,
    });
  });

  it('rejects an assigned order with a reason', async () => {
    ordersService.decideMoverOrder.mockResolvedValue({
      id: orderId,
      moverDecision: MoverDecision.REJECTED,
      rejectionReason: 'Schedule conflict',
    });

    await request(app.getHttpServer())
      .post(`/api/v1/mover/orders/${orderId}/decision`)
      .set('Authorization', 'Bearer mover-token')
      .send({
        decision: MoverDecision.REJECTED,
        rejectionReason: 'Schedule conflict',
      })
      .expect(201);

    expect(ordersService.decideMoverOrder).toHaveBeenCalledWith(
      orderId,
      moverId,
      {
        decision: MoverDecision.REJECTED,
        rejectionReason: 'Schedule conflict',
      },
    );
  });

  it('rejects unauthenticated requests', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/mover/orders')
      .expect(401);

    expect(ordersService.listMoverOrders).not.toHaveBeenCalled();
  });

  it('forbids authenticated users who are not movers', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/mover/orders')
      .set('Authorization', 'Bearer admin-token')
      .expect(403);

    expect(ordersService.listMoverOrders).not.toHaveBeenCalled();
  });

  it('rejects malformed order IDs and invalid decisions', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/mover/orders/not-a-uuid/decision')
      .set('Authorization', 'Bearer mover-token')
      .send({ decision: MoverDecision.ACCEPTED })
      .expect(400);

    await request(app.getHttpServer())
      .post(`/api/v1/mover/orders/${orderId}/decision`)
      .set('Authorization', 'Bearer mover-token')
      .send({ decision: MoverDecision.PENDING })
      .expect(400);

    expect(ordersService.decideMoverOrder).not.toHaveBeenCalled();
  });

  it('rejects an empty rejection reason and unknown request fields', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/mover/orders/${orderId}/decision`)
      .set('Authorization', 'Bearer mover-token')
      .send({
        decision: MoverDecision.REJECTED,
        rejectionReason: '   ',
      })
      .expect(400);

    await request(app.getHttpServer())
      .post(`/api/v1/mover/orders/${orderId}/decision`)
      .set('Authorization', 'Bearer mover-token')
      .send({
        decision: MoverDecision.ACCEPTED,
        moverId,
      })
      .expect(400);

    expect(ordersService.decideMoverOrder).not.toHaveBeenCalled();
  });

  it('advances the authenticated mover order to its next stage', async () => {
    ordersService.updateMoverOrderStage.mockResolvedValue({
      id: orderId,
      executionStage: 'PACKING',
    });

    await request(app.getHttpServer())
      .patch(`/api/v1/mover/orders/${orderId}/stage`)
      .set('Authorization', 'Bearer mover-token')
      .send({ stage: 'PACKING' })
      .expect(200);

    expect(ordersService.updateMoverOrderStage).toHaveBeenCalledWith(
      orderId,
      moverId,
      'PACKING',
    );
  });

  it('rejects invalid stages and non-mover access', async () => {
    await request(app.getHttpServer())
      .patch(`/api/v1/mover/orders/${orderId}/stage`)
      .set('Authorization', 'Bearer mover-token')
      .send({ stage: 'NOT_STARTED' })
      .expect(400);

    await request(app.getHttpServer())
      .patch(`/api/v1/mover/orders/${orderId}/stage`)
      .set('Authorization', 'Bearer admin-token')
      .send({ stage: 'PACKING' })
      .expect(403);

    expect(ordersService.updateMoverOrderStage).not.toHaveBeenCalled();
  });

  describe('PATCH /mover/orders/:id/location', () => {
    it('passes the authenticated mover id and the coordinates to the service', async () => {
      const stored = {
        latitude: 33.512,
        longitude: 36.277,
        updatedAt: '2026-12-08T10:00:00.000Z',
      };
      ordersService.updateMoverLocation.mockResolvedValue(stored);

      const response = await request(app.getHttpServer())
        .patch(`/api/v1/mover/orders/${orderId}/location`)
        .set('Authorization', 'Bearer mover-token')
        .send({ latitude: 33.512, longitude: 36.277 })
        .expect(200);

      expect(response.body).toEqual({
        success: true,
        message: 'Request completed successfully',
        data: stored,
      });
      expect(ordersService.updateMoverLocation).toHaveBeenCalledWith(
        orderId,
        moverId,
        { latitude: 33.512, longitude: 36.277 },
      );
    });

    it.each([
      [{ latitude: 91, longitude: 36 }],
      [{ latitude: 33, longitude: -181 }],
      [{ latitude: '33', longitude: 36 }],
      [{ latitude: 33 }],
      [{ latitude: 33, longitude: 36, extra: true }],
    ])('rejects invalid coordinates %j', async (body) => {
      await request(app.getHttpServer())
        .patch(`/api/v1/mover/orders/${orderId}/location`)
        .set('Authorization', 'Bearer mover-token')
        .send(body)
        .expect(400);
      expect(ordersService.updateMoverLocation).not.toHaveBeenCalled();
    });

    it('does not let an admin token report a mover location', async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/mover/orders/${orderId}/location`)
        .set('Authorization', 'Bearer admin-token')
        .send({ latitude: 33, longitude: 36 })
        .expect(403);
      expect(ordersService.updateMoverLocation).not.toHaveBeenCalled();
    });
  });
});
