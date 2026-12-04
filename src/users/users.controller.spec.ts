import {
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { UserRole } from '@prisma/client';
import type { Request } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types';
import { Reflector } from '@nestjs/core';
import { AllExceptionsFilter } from '../common/filters/http-exception.filter';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ResponseInterceptor } from '../common/interceptors/response.interceptor';
import { UsersController } from './users.controller';
import { CustomersController } from './customers.controller';
import { AdminsController } from './admins.controller';
import { UsersService } from './users.service';

describe('UsersController (HTTP)', () => {
  let app: INestApplication<App>;

  const usersService = {
    createAdmin: jest.fn(),
    listAdmins: jest.fn(),
    setAdminActiveStatus: jest.fn(),
    listCustomers: jest.fn(),
    createMover: jest.fn(),
    listMovers: jest.fn(),
    setMoverActiveStatus: jest.fn(),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AdminsController, CustomersController, UsersController],
      providers: [{ provide: UsersService, useValue: usersService }, Reflector],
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
            id: 'admin-id',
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

  it('lists customers with a parsed active-state filter', async () => {
    usersService.listCustomers.mockResolvedValue([]);

    await request(app.getHttpServer())
      .get('/api/v1/admin/customers?isActive=false')
      .set('Authorization', 'Bearer admin-token')
      .expect(200);

    expect(usersService.listCustomers).toHaveBeenCalledWith(false);
  });

  it('creates an admin through the admin-only HTTP route', async () => {
    const admin = {
      id: 'admin-2',
      fullName: 'Sara Admin',
      email: 'sara@example.com',
      role: UserRole.ADMIN,
      isActive: true,
    };
    usersService.createAdmin.mockResolvedValue(admin);

    const response = await request(app.getHttpServer())
      .post('/api/v1/admin/admins')
      .set('Authorization', 'Bearer admin-token')
      .send({
        fullName: 'Sara Admin',
        email: 'SARA@example.com',
        phone: '+963912345679',
        password: 'StrongPass1!',
      })
      .expect(201);

    expect(usersService.createAdmin).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'sara@example.com' }),
    );
    expect(response.body.data).toEqual(admin);
  });

  it('lists admins with the parsed active-state filter', async () => {
    usersService.listAdmins.mockResolvedValue([]);

    await request(app.getHttpServer())
      .get('/api/v1/admin/admins?isActive=false')
      .set('Authorization', 'Bearer admin-token')
      .expect(200);

    expect(usersService.listAdmins).toHaveBeenCalledWith(false);
  });

  it('updates admin status and passes the current admin identity', async () => {
    usersService.setAdminActiveStatus.mockResolvedValue({
      id: 'admin-2',
      role: UserRole.ADMIN,
      isActive: false,
    });

    await request(app.getHttpServer())
      .patch('/api/v1/admin/admins/9b03a836-8d75-4bbc-8ac7-8cb638e3c04b/status')
      .set('Authorization', 'Bearer admin-token')
      .send({ isActive: false })
      .expect(200);

    expect(usersService.setAdminActiveStatus).toHaveBeenCalledWith(
      '9b03a836-8d75-4bbc-8ac7-8cb638e3c04b',
      false,
      'admin-id',
    );
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  it('creates a mover through the admin-only HTTP route', async () => {
    const mover = {
      id: 'mover-1',
      fullName: 'Ahmad Al-Ali',
      email: 'ahmad@example.com',
      role: UserRole.MOVER,
      isActive: true,
    };
    usersService.createMover.mockResolvedValue(mover);

    const response = await request(app.getHttpServer())
      .post('/api/v1/admin/movers')
      .set('Authorization', 'Bearer admin-token')
      .send({
        fullName: 'Ahmad Al-Ali',
        email: 'AHMAD@example.com',
        phone: '+963912345678',
        password: 'StrongPass1!',
      })
      .expect(201);

    expect(usersService.createMover).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'ahmad@example.com' }),
    );
    expect(response.body).toEqual(
      expect.objectContaining({
        success: true,
        data: mover,
      }),
    );
  });

  it('lists movers with a parsed active-state filter', async () => {
    usersService.listMovers.mockResolvedValue([]);

    await request(app.getHttpServer())
      .get('/api/v1/admin/movers?isActive=true')
      .set('Authorization', 'Bearer admin-token')
      .expect(200);

    expect(usersService.listMovers).toHaveBeenCalledWith(true);
  });

  it('supports filtering inactive movers', async () => {
    usersService.listMovers.mockResolvedValue([]);

    await request(app.getHttpServer())
      .get('/api/v1/admin/movers?isActive=false')
      .set('Authorization', 'Bearer admin-token')
      .expect(200);

    expect(usersService.listMovers).toHaveBeenCalledWith(false);
  });

  it('updates mover status using a UUID and a validated boolean body', async () => {
    usersService.setMoverActiveStatus.mockResolvedValue({
      id: '9b03a836-8d75-4bbc-8ac7-8cb638e3c04b',
      role: UserRole.MOVER,
      isActive: false,
    });

    await request(app.getHttpServer())
      .patch('/api/v1/admin/movers/9b03a836-8d75-4bbc-8ac7-8cb638e3c04b/status')
      .set('Authorization', 'Bearer admin-token')
      .send({ isActive: false })
      .expect(200);

    expect(usersService.setMoverActiveStatus).toHaveBeenCalledWith(
      '9b03a836-8d75-4bbc-8ac7-8cb638e3c04b',
      false,
    );
  });

  it('rejects requests without a bearer token', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/admin/movers')
      .expect(401);

    expect(response.body.success).toBe(false);
  });

  it('forbids authenticated non-admin users', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/admin/movers')
      .set('Authorization', 'Bearer mover-token')
      .expect(403);

    expect(usersService.listMovers).not.toHaveBeenCalled();
  });

  it('rejects invalid mover data before calling the service', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/admin/movers')
      .set('Authorization', 'Bearer admin-token')
      .send({
        fullName: 'A',
        email: 'not-an-email',
        password: 'weak',
      })
      .expect(400);

    expect(response.body.success).toBe(false);
    expect(usersService.createMover).not.toHaveBeenCalled();
  });

  it('rejects non-boolean active-state query values', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/admin/movers?isActive=maybe')
      .set('Authorization', 'Bearer admin-token')
      .expect(400);

    expect(usersService.listMovers).not.toHaveBeenCalled();
  });
});
