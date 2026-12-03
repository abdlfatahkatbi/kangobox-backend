import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { UserRole } from '@prisma/client';
import { BoxesController } from './boxes.controller';
import { BoxesService } from './boxes.service';
import { QueryBoxesDto } from './dto/query-boxes.dto';
import { UpdateBoxDto } from './dto/update-box.dto';

describe('BoxesController', () => {
  const boxesService = {
    findAll: jest.fn(),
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

    await app.close();
  });
});
