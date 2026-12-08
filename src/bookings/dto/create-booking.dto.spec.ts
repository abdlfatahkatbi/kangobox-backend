import { ValidationPipe } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  CreateBookingDto,
  CreateBookingServiceDto,
} from './create-booking.dto';
import { MAX_BOXES, MAX_SERVICES } from './booking-limits';

describe('CreateBookingDto', () => {
  const validationPipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });
  const bodyMetadata = {
    type: 'body' as const,
    metatype: CreateBookingDto,
    data: '',
  };

  const validBooking = {
    customerName: 'Ahmad Al-Ali',
    customerPhone: '+963912345678',
    pickupAddress: '12 Example Street',
    dropoffAddress: '34 Sample Avenue',
    boxesCount: 5,
    scheduledAt: '2026-12-12T08:00:00.000Z',
    services: [
      {
        serviceId: '550e8400-e29b-41d4-a716-446655440000',
        quantity: 2,
      },
    ],
  };

  it('accepts a valid booking with optional services', async () => {
    const dto = plainToInstance(CreateBookingDto, validBooking);

    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('rejects non-positive counts and duplicate service IDs', async () => {
    const dto = plainToInstance(CreateBookingDto, {
      ...validBooking,
      boxesCount: 0,
      services: [
        validBooking.services[0],
        { ...validBooking.services[0], quantity: 3 },
      ],
    });

    const errors = await validate(dto);

    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['boxesCount', 'services']),
    );
  });

  it('accepts omitted services and an empty services array', async () => {
    const { services: _services, ...bookingWithoutServices } = validBooking;

    await expect(
      validate(plainToInstance(CreateBookingDto, bookingWithoutServices)),
    ).resolves.toHaveLength(0);
    await expect(
      validate(
        plainToInstance(CreateBookingDto, { ...validBooking, services: [] }),
      ),
    ).resolves.toHaveLength(0);
  });

  it('rejects services set to null', async () => {
    const dto = plainToInstance(CreateBookingDto, {
      ...validBooking,
      services: null,
    });

    const errors = await validate(dto);

    expect(errors.map((error) => error.property)).toContain('services');
  });

  it.each([
    'customerId',
    'moverId',
    'boxRentalPrice',
    'estimatedTotal',
    'unitPrice',
  ])('rejects client-supplied %s', async (field) => {
    await expect(
      validationPipe.transform(
        { ...validBooking, [field]: 'client-value' },
        bodyMetadata,
      ),
    ).rejects.toThrow();
  });

  it('rejects a non-integer box count', async () => {
    const dto = plainToInstance(CreateBookingDto, {
      ...validBooking,
      boxesCount: 1.5,
    });

    const errors = await validate(dto);

    expect(errors.map((error) => error.property)).toContain('boxesCount');
  });

  it('accepts the shared maximum box and service counts', async () => {
    const services = Array.from({ length: MAX_SERVICES }, (_, index) => ({
      serviceId: `550e8400-e29b-41d4-a716-${index
        .toString()
        .padStart(12, '0')}`,
      quantity: 1,
    }));
    const dto = plainToInstance(CreateBookingDto, {
      ...validBooking,
      boxesCount: MAX_BOXES,
      services,
    });

    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('rejects create bookings above the shared box or service limits', async () => {
    const services = Array.from({ length: MAX_SERVICES + 1 }, (_, index) => ({
      serviceId: `550e8400-e29b-41d4-a716-${index
        .toString()
        .padStart(12, '0')}`,
      quantity: 1,
    }));
    const dto = plainToInstance(CreateBookingDto, {
      ...validBooking,
      boxesCount: MAX_BOXES + 1,
      services,
    });

    const errors = await validate(dto);

    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['boxesCount', 'services']),
    );
    expect(
      errors.find((error) => error.property === 'services')?.constraints,
    ).toHaveProperty('arrayMaxSize');
  });

  it('validates service quantities and UUIDs', async () => {
    const dto = plainToInstance(CreateBookingServiceDto, {
      serviceId: '550e8400-e29b-41d4-a716-446655440000',
      quantity: 1.5,
    });

    const errors = await validate(dto);

    expect(errors.map((error) => error.property)).toContain('quantity');
  });

  it('rejects an invalid service UUID', async () => {
    const dto = plainToInstance(CreateBookingServiceDto, {
      serviceId: 'not-a-uuid',
      quantity: 1,
    });

    const errors = await validate(dto);

    expect(errors.map((error) => error.property)).toContain('serviceId');
  });

  describe('GPS coordinates', () => {
    const withCoordinates = {
      ...validBooking,
      pickupLatitude: 36.1955,
      pickupLongitude: 37.1315,
      dropoffLatitude: 36.2085,
      dropoffLongitude: 37.1475,
    };

    it('accepts a booking without coordinates', async () => {
      const dto = plainToInstance(CreateBookingDto, validBooking);
      await expect(validate(dto)).resolves.toHaveLength(0);
    });

    it('accepts both coordinate pairs', async () => {
      const dto = plainToInstance(CreateBookingDto, withCoordinates);
      await expect(validate(dto)).resolves.toHaveLength(0);
    });

    it('accepts explicit nulls', async () => {
      const dto = plainToInstance(CreateBookingDto, {
        ...validBooking,
        pickupLatitude: null,
        pickupLongitude: null,
      });
      await expect(validate(dto)).resolves.toHaveLength(0);
    });

    it.each([
      ['pickupLatitude', 90.5],
      ['pickupLatitude', -91],
      ['pickupLongitude', 180.1],
      ['dropoffLatitude', 'abc'],
      ['dropoffLongitude', -200],
    ])('rejects %s = %p', async (field, value) => {
      const dto = plainToInstance(CreateBookingDto, {
        ...withCoordinates,
        [field]: value,
      });
      const errors = await validate(dto);
      expect(errors.map((error) => error.property)).toContain(field);
    });

    it.each([
      ['pickupLatitude', 'pickupLongitude'],
      ['dropoffLongitude', 'dropoffLatitude'],
    ])('requires %s to be sent together with %s', async (sent, missing) => {
      const dto = plainToInstance(CreateBookingDto, {
        ...validBooking,
        [sent]: 10,
      });
      const errors = await validate(dto);
      expect(errors.map((error) => error.property)).toContain(missing);
    });
  });
});
