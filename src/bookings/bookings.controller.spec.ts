import { ExecutionContext } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { UserRole } from '@prisma/client';
import { ROLES_KEY } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { BookingsController } from './bookings.controller';
import { BookingsService } from './bookings.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { QueryBookingsDto } from './dto/query-bookings.dto';

describe('BookingsController', () => {
  const bookingsService = {
    create: jest.fn(),
    listMine: jest.fn(),
    findOneMine: jest.fn(),
    trackMine: jest.fn(),
  };
  let controller: BookingsController;

  const dto: CreateBookingDto = {
    customerName: 'Ahmad Al-Ali',
    customerPhone: '+963912345678',
    pickupAddress: '12 Example Street',
    dropoffAddress: '34 Sample Avenue',
    boxesCount: 2,
    scheduledAt: '2026-12-12T08:00:00.000Z',
  };
  const createHandler = Object.getOwnPropertyDescriptor(
    BookingsController.prototype,
    'create',
  )?.value;
  const listHandler = Object.getOwnPropertyDescriptor(
    BookingsController.prototype,
    'listMine',
  )?.value;
  const trackHandler = Object.getOwnPropertyDescriptor(
    BookingsController.prototype,
    'trackMine',
  )?.value;
  const findOneHandler = Object.getOwnPropertyDescriptor(
    BookingsController.prototype,
    'findOne',
  )?.value;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [BookingsController],
      providers: [{ provide: BookingsService, useValue: bookingsService }],
    }).compile();

    controller = module.get(BookingsController);
  });

  it('requires JWT authentication and the CUSTOMER role on the endpoint', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, createHandler)).toEqual([
      JwtAuthGuard,
      RolesGuard,
    ]);
    expect(Reflect.getMetadata(ROLES_KEY, createHandler)).toEqual([
      UserRole.CUSTOMER,
    ]);
  });

  it('uses the authenticated CUSTOMER identity instead of request body data', async () => {
    await controller.create(dto, {
      id: 'authenticated-customer',
    });

    expect(bookingsService.create).toHaveBeenCalledWith(
      dto,
      'authenticated-customer',
    );
  });

  it.each([
    ['guest/unauthenticated request', undefined, false],
    ['ADMIN', { role: UserRole.ADMIN }, false],
    ['MOVER', { role: UserRole.MOVER }, false],
    ['CUSTOMER', { role: UserRole.CUSTOMER }, true],
  ])('applies the CUSTOMER-only role policy to %s', (_label, user, allowed) => {
    const rolesGuard = new RolesGuard(new Reflector());
    const context = {
      getHandler: () => createHandler,
      getClass: () => BookingsController,
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
    } as ExecutionContext;

    expect(rolesGuard.canActivate(context)).toBe(allowed);
  });

  it.each([
    ['listMine', listHandler],
    ['findOne', findOneHandler],
    ['trackMine', trackHandler],
  ])(
    'requires JWT authentication and the CUSTOMER role on %s',
    (_name, handler) => {
      expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toEqual([
        JwtAuthGuard,
        RolesGuard,
      ]);
      expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual([
        UserRole.CUSTOMER,
      ]);
    },
  );

  it('scopes the booking list to the authenticated customer identity', async () => {
    const query = new QueryBookingsDto();

    await controller.listMine({ id: 'customer-a' }, query);

    expect(bookingsService.listMine).toHaveBeenCalledWith(
      'customer-a',
      query,
    );
  });

  it('scopes the booking detail to the authenticated customer identity', async () => {
    await controller.findOne('00000000-0000-4000-8000-000000000000', {
      id: 'customer-a',
    });

    expect(bookingsService.findOneMine).toHaveBeenCalledWith(
      '00000000-0000-4000-8000-000000000000',
      'customer-a',
    );
  });

  it('scopes live tracking to the authenticated customer identity', async () => {
    await controller.trackMine('KGB-1', { id: 'customer-a' });

    expect(bookingsService.trackMine).toHaveBeenCalledWith('KGB-1', 'customer-a');
  });
});
