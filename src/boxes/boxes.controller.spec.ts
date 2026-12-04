import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { UserRole } from '@prisma/client';
import request from 'supertest';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { BoxesController } from './boxes.controller';
import { BoxesService } from './boxes.service';
import { QueryBoxesDto } from './dto/query-boxes.dto';
import { UpdateBoxDto } from './dto/update-box.dto';

describe('BoxesController', () => {
  const boxesService = {
    findAll: jest.fn(),
    getStats: jest.fn(),
    create: jest.fn(),
    findById: jest.fn(),
    update: jest.fn(),
    getQrCode: jest.fn(),
    findByQrPayload: jest.fn(),
  };
  let controller: BoxesController;
  const user = { id: 'mover-id', role: UserRole.MOVER };
  const boxId = 'c0a80123-4567-489a-8abc-123456789012';

  beforeEach(() => {
    jest.clearAllMocks();
    controller = new BoxesController(boxesService as unknown as BoxesService);
  });

  it('passes pagination and authenticated identity to the listing service', async () => {
    const query = { page: 2, limit: 10 } as QueryBoxesDto;

    await controller.findAll(query, user);

    expect(boxesService.findAll).toHaveBeenCalledWith(user, query);
  });

  it('passes the authenticated identity to box update and QR lookup operations', async () => {
    const dto = { room: 'Kitchen' } as UpdateBoxDto;

    await controller.update(boxId, dto, user);
    await controller.findByQrPayload('a'.repeat(64), user);

    expect(boxesService.update).toHaveBeenCalledWith(boxId, dto, user);
    expect(boxesService.findByQrPayload).toHaveBeenCalledWith(
      'a'.repeat(64),
      user,
    );
  });

  it('documents the QR endpoints', async () => {
    const module = await Test.createTestingModule({
      controllers: [BoxesController],
      providers: [{ provide: BoxesService, useValue: boxesService }],
    }).compile();
    const app: INestApplication = module.createNestApplication();
    await app.init();

    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().addBearerAuth().build(),
    );

    expect(document.paths['/boxes/{id}/qr']?.get).toBeDefined();
    expect(document.paths['/boxes/qr/{qrPayload}']?.get).toBeDefined();
    expect(document.paths['/boxes/stats']?.get).toBeDefined();

    await app.close();
  });

  it('passes the authenticated identity to the status counters', async () => {
    await controller.getStats(user);

    expect(boxesService.getStats).toHaveBeenCalledWith(user);
  });

  it('passes the create payload and authenticated identity to box creation', async () => {
    const dto = { orderId: 'order-id', boxName: 'Garage Box' };

    await controller.create(dto, user);

    expect(boxesService.create).toHaveBeenCalledWith(dto, user);
  });

  it('documents POST /boxes', async () => {
    const module = await Test.createTestingModule({
      controllers: [BoxesController],
      providers: [{ provide: BoxesService, useValue: boxesService }],
    }).compile();
    const app: INestApplication = module.createNestApplication();
    await app.init();

    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().addBearerAuth().build(),
    );

    expect(document.paths['/boxes']?.post).toBeDefined();

    await app.close();
  });

  it('registers GET /boxes/stats before GET /boxes/:id', async () => {
    const module = await Test.createTestingModule({
      controllers: [BoxesController],
      providers: [{ provide: BoxesService, useValue: boxesService }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    const app: INestApplication = module.createNestApplication();
    await app.init();

    boxesService.getStats.mockResolvedValue({
      total: 1,
      pending: 1,
      packed: 0,
      inTransit: 0,
      delivered: 0,
    });

    // 'stats' would fail ParseUUIDPipe if GET /boxes/:id swallowed it first.
    await request(app.getHttpServer()).get('/boxes/stats').expect(200);

    expect(boxesService.getStats).toHaveBeenCalled();
    expect(boxesService.findById).not.toHaveBeenCalled();

    await app.close();
  });
});
