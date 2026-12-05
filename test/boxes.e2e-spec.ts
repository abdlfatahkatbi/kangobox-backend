import { INestApplication, ValidationPipe } from '@nestjs/common';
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
import { BoxStatus, UserRole } from '@prisma/client';
import request from 'supertest';
import { App } from 'supertest/types';
import { BoxesController } from '../src/boxes/boxes.controller';
import { BoxesService } from '../src/boxes/boxes.service';
import { AllExceptionsFilter } from '../src/common/filters/http-exception.filter';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard';
import { RolesGuard } from '../src/common/guards/roles.guard';
import { ResponseInterceptor } from '../src/common/interceptors/response.interceptor';
import { PrismaService } from '../src/prisma/prisma.service';
import { StorageService } from '../src/storage/storage.service';

describe('Boxes endpoints (e2e)', () => {
  let app: INestApplication<App>;

  const boxId = 'c0a80123-4567-489a-8abc-123456789012';
  const customerId = 'customer-id';
  const moverId = 'mover-id';
  const qrPayload = 'b'.repeat(64);
  const box = {
    id: boxId,
    orderId: 'order-id',
    boxCode: 'KGB-123-BOX-1',
    qrPayload,
    qrImageUrl: null as string | null,
    qrImagePublicId: null as string | null,
    boxName: 'Kitchen Box',
    room: 'Kitchen',
    isFragile: false,
    contents: ['Plates'],
    status: BoxStatus.PENDING,
    createdAt: new Date('2026-12-01T10:00:00.000Z'),
    updatedAt: new Date('2026-12-01T10:00:00.000Z'),
    order: { customerId, moverId },
  };

  const prisma = {
    $transaction:
      jest.fn<(operations: Promise<unknown>[]) => Promise<unknown[]>>(),
    orderBox: {
      findMany: jest.fn<PrismaService['orderBox']['findMany']>(),
      count: jest.fn<PrismaService['orderBox']['count']>(),
      findUnique:
        jest.fn<
          (
            ...args: Parameters<PrismaService['orderBox']['findUnique']>
          ) => Promise<typeof box | null>
        >(),
      update: jest.fn<PrismaService['orderBox']['update']>(),
      updateMany: jest.fn<PrismaService['orderBox']['updateMany']>(),
    },
  };
  const storageService = {
    uploadImage: jest.fn<StorageService['uploadImage']>().mockResolvedValue({
      imageUrl:
        'https://res.cloudinary.com/test/image/authenticated/boxes/qr.png',
      publicId: 'kangobox/boxes/qr',
      format: 'png',
      bytes: 100,
      width: 256,
      height: 256,
    }),
    deleteImage: jest
      .fn<StorageService['deleteImage']>()
      .mockResolvedValue(undefined),
    createPrivateAccessUrl: jest
      .fn<StorageService['createPrivateAccessUrl']>()
      .mockReturnValue({
        url: 'https://signed.example/private.png',
        expiresAt: new Date('2026-12-01T10:05:00.000Z'),
      }),
  };

  const auth = (role: UserRole, userId: string) => ({
    Authorization: 'Bearer e2e-test-token',
    'x-test-role': role,
    'x-test-user': userId,
  });

  beforeAll(async () => {
    const authGuard = {
      canActivate: (context: {
        switchToHttp: () => { getRequest: () => Record<string, any> };
      }) => {
        const req = context.switchToHttp().getRequest();
        if (
          req.headers.authorization !== 'Bearer e2e-test-token' ||
          !req.headers['x-test-user'] ||
          !req.headers['x-test-role']
        ) {
          return false;
        }
        req.user = {
          id: req.headers['x-test-user'],
          role: req.headers['x-test-role'],
        };
        return true;
      },
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [BoxesController],
      providers: [
        BoxesService,
        RolesGuard,
        { provide: PrismaService, useValue: prisma },
        { provide: StorageService, useValue: storageService },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue(authGuard)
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
    prisma.$transaction.mockImplementation((operations: Promise<unknown>[]) =>
      Promise.all(operations),
    );
    prisma.orderBox.findMany.mockResolvedValue([box]);
    prisma.orderBox.count.mockResolvedValue(1);
    prisma.orderBox.findUnique.mockResolvedValue(box);
    prisma.orderBox.update.mockResolvedValue({
      ...box,
      boxName: 'Updated Box',
    });
    prisma.orderBox.updateMany.mockResolvedValue({ count: 1 });
    storageService.uploadImage.mockResolvedValue({
      imageUrl:
        'https://res.cloudinary.com/test/image/authenticated/boxes/qr.png',
      publicId: 'kangobox/boxes/qr',
      format: 'png',
      bytes: 100,
      width: 256,
      height: 256,
    });
    storageService.createPrivateAccessUrl.mockReturnValue({
      url: 'https://signed.example/private.png',
      expiresAt: new Date('2026-12-01T10:05:00.000Z'),
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('requires authentication and allows ADMIN to list all boxes', async () => {
    await request(app.getHttpServer()).get('/api/v1/boxes').expect(403);

    const response = await request(app.getHttpServer())
      .get('/api/v1/boxes')
      .set(auth(UserRole.ADMIN, 'admin-id'))
      .expect(200);

    expect(response.body.data.items).toHaveLength(1);
    expect(prisma.orderBox.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: {} }),
    );
  });

  it('restricts mover listing and box access to their assigned orders', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/boxes')
      .set(auth(UserRole.MOVER, moverId))
      .expect(200);

    expect(prisma.orderBox.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { order: { moverId } },
      }),
    );

    prisma.orderBox.findUnique.mockResolvedValueOnce({
      ...box,
      order: { customerId, moverId: 'another-mover' },
    });
    await request(app.getHttpServer())
      .get(`/api/v1/boxes/${boxId}`)
      .set(auth(UserRole.MOVER, moverId))
      .expect(403);
  });

  it('restricts customer listing and detail access to their own orders', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/boxes')
      .set(auth(UserRole.CUSTOMER, customerId))
      .expect(200);

    expect(prisma.orderBox.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { order: { customerId } },
      }),
    );

    prisma.orderBox.findUnique.mockResolvedValueOnce({
      ...box,
      order: { customerId: 'another-customer', moverId },
    });
    await request(app.getHttpServer())
      .get(`/api/v1/boxes/${boxId}`)
      .set(auth(UserRole.CUSTOMER, customerId))
      .expect(403);
  });

  it('updates box details while rejecting extra protected fields', async () => {
    await request(app.getHttpServer())
      .patch(`/api/v1/boxes/${boxId}`)
      .set(auth(UserRole.MOVER, moverId))
      .send({ boxName: 'Updated Box', isFragile: true })
      .expect(200);

    expect(prisma.orderBox.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: boxId },
        data: { boxName: 'Updated Box', isFragile: true },
      }),
    );

    await request(app.getHttpServer())
      .patch(`/api/v1/boxes/${boxId}`)
      .set(auth(UserRole.MOVER, moverId))
      .send({ status: 'DELIVERED' })
      .expect(400);

    await request(app.getHttpServer())
      .patch(`/api/v1/boxes/${boxId}`)
      .set(auth(UserRole.CUSTOMER, customerId))
      .send({ room: 'Living room' })
      .expect(200);
  });

  it('generates QR images from the existing payload and returns an expiring URL', async () => {
    const response = await request(app.getHttpServer())
      .get(`/api/v1/boxes/${boxId}/qr`)
      .set(auth(UserRole.ADMIN, 'admin-id'))
      .expect(200);

    expect(response.body.data.imageUrl).toBe(
      'https://signed.example/private.png',
    );
    expect(storageService.uploadImage).toHaveBeenCalledTimes(1);
    expect(prisma.orderBox.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          qrImageUrl:
            'https://res.cloudinary.com/test/image/authenticated/boxes/qr.png',
          qrImagePublicId: 'kangobox/boxes/qr',
        },
      }),
    );
  });

  it('returns only safe box data when scanning a QR payload', async () => {
    const response = await request(app.getHttpServer())
      .get(`/api/v1/boxes/qr/${qrPayload}`)
      .set(auth(UserRole.CUSTOMER, customerId))
      .expect(200);

    expect(response.body.data).toEqual({
      boxCode: box.boxCode,
      boxName: box.boxName,
      room: box.room,
      isFragile: false,
      contents: ['Plates'],
      status: BoxStatus.PENDING,
    });
    expect(JSON.stringify(response.body)).not.toContain(customerId);
    expect(JSON.stringify(response.body)).not.toContain(qrPayload);
  });

  it('rejects invalid UUIDs and invalid update DTO values', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/boxes/not-a-uuid')
      .set(auth(UserRole.ADMIN, 'admin-id'))
      .expect(400);

    await request(app.getHttpServer())
      .patch(`/api/v1/boxes/${boxId}`)
      .set(auth(UserRole.ADMIN, 'admin-id'))
      .send({ isFragile: 'yes' })
      .expect(400);
  });
});
