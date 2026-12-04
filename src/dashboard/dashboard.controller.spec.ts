import {
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { UserRole } from '@prisma/client';
import type { Request } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AllExceptionsFilter } from '../common/filters/http-exception.filter';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { ResponseInterceptor } from '../common/interceptors/response.interceptor';
import { DashboardController } from './dashboard.controller';
import { MoverDashboardController } from './mover-dashboard.controller';
import { DashboardService } from './dashboard.service';

describe('DashboardController (HTTP)', () => {
  let app: INestApplication<App>;

  const dashboardService = {
    getOverview: jest.fn(),
    getMoverOverview: jest.fn(),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [DashboardController, MoverDashboardController],
      providers: [
        { provide: DashboardService, useValue: dashboardService },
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
            id:
              authorization === 'Bearer admin-token' ? 'admin-id' : 'mover-id',
            role:
              authorization === 'Bearer admin-token'
                ? UserRole.ADMIN
                : authorization === 'Bearer mover-token'
                  ? UserRole.MOVER
                  : UserRole.CUSTOMER,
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

  it('returns the dashboard summary to an admin', async () => {
    const summary = {
      orders: { total: 0 },
      customers: { total: 0, active: 0, inactive: 0 },
      movers: { total: 0, active: 0, inactive: 0 },
    };
    dashboardService.getOverview.mockResolvedValue(summary);

    const response = await request(app.getHttpServer())
      .get('/api/v1/admin/dashboard')
      .set('Authorization', 'Bearer admin-token')
      .expect(200);

    expect(dashboardService.getOverview).toHaveBeenCalledTimes(1);
    expect(response.body.data).toEqual(summary);
  });

  it('denies access to non-admin users', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/admin/dashboard')
      .set('Authorization', 'Bearer mover-token')
      .expect(403);

    expect(dashboardService.getOverview).not.toHaveBeenCalled();
  });

  it('returns the mover dashboard using the authenticated mover ID', async () => {
    const dashboard = {
      summary: { assignedOrders: 0 },
      orders: { items: [], pagination: { page: 1, limit: 20, total: 0 } },
    };
    dashboardService.getMoverOverview.mockResolvedValue(dashboard);

    const response = await request(app.getHttpServer())
      .get('/api/v1/mover/dashboard?page=2&limit=5')
      .set('Authorization', 'Bearer mover-token')
      .expect(200);

    expect(dashboardService.getMoverOverview).toHaveBeenCalledWith(
      'mover-id',
      expect.objectContaining({ page: 2, limit: 5 }),
    );
    expect(response.body.data).toEqual(dashboard);
  });

  it('denies access to non-mover users on the mover dashboard', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/mover/dashboard')
      .set('Authorization', 'Bearer admin-token')
      .expect(403);

    expect(dashboardService.getMoverOverview).not.toHaveBeenCalled();
  });
});
