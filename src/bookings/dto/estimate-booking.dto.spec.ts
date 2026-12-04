import { ValidationPipe } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  EstimateBookingDto,
  EstimateBookingServiceDto,
  MAX_BOXES,
  MAX_SERVICES,
} from './estimate-booking.dto';

describe('EstimateBookingDto', () => {
  const validationPipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });
  const bodyMetadata = {
    type: 'body' as const,
    metatype: EstimateBookingDto,
    data: '',
  };
  const validEstimate = {
    boxesCount: 5,
    services: [
      {
        serviceId: '550e8400-e29b-41d4-a716-446655440000',
        quantity: 2,
      },
    ],
  };

  it.each([0, -1, '5', MAX_BOXES + 1])(
    'rejects invalid boxesCount value %s',
    async (boxesCount) => {
      const dto = plainToInstance(EstimateBookingDto, {
        ...validEstimate,
        boxesCount,
      });

      await expect(validate(dto)).resolves.toEqual(
        expect.arrayContaining([
          expect.objectContaining({ property: 'boxesCount' }),
        ]),
      );
    },
  );

  it('accepts omitted services and an empty array', async () => {
    const { services: _services, ...withoutServices } = validEstimate;

    await expect(
      validate(plainToInstance(EstimateBookingDto, withoutServices)),
    ).resolves.toHaveLength(0);
    await expect(
      validate(
        plainToInstance(EstimateBookingDto, {
          ...validEstimate,
          services: [],
        }),
      ),
    ).resolves.toHaveLength(0);
  });

  it('rejects services set to null', async () => {
    const dto = plainToInstance(EstimateBookingDto, {
      ...validEstimate,
      services: null,
    });

    await expect(validate(dto)).resolves.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ property: 'services' }),
      ]),
    );
  });

  it('accepts the shared maximum box and service counts', async () => {
    const services = Array.from({ length: MAX_SERVICES }, (_, index) => ({
      serviceId: `550e8400-e29b-41d4-a716-${index
        .toString()
        .padStart(12, '0')}`,
      quantity: 1,
    }));
    const dto = plainToInstance(EstimateBookingDto, {
      boxesCount: MAX_BOXES,
      services,
    });

    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('rejects extra fields and client-supplied prices', async () => {
    await expect(
      validationPipe.transform(
        {
          boxesCount: 5,
          customerId: 'customer-id',
          orderId: 'order-id',
          estimatedTotal: 100,
          unitPrice: 10,
        },
        bodyMetadata,
      ),
    ).rejects.toThrow();
  });

  it('rejects invalid UUIDs, non-positive quantities, and duplicate services', async () => {
    const dto = plainToInstance(EstimateBookingDto, {
      boxesCount: 5,
      services: [
        {
          serviceId: 'not-a-uuid',
          quantity: 2,
        },
        {
          serviceId: '550e8400-e29b-41d4-a716-446655440000',
          quantity: 0,
        },
        {
          serviceId: '550e8400-e29b-41d4-a716-446655440000',
          quantity: 1,
        },
      ],
    });

    const errors = await validate(dto);

    expect(errors.map((error) => error.property)).toContain('services');
    const servicesError = errors.find((error) => error.property === 'services');
    expect(servicesError?.constraints).toHaveProperty('arrayUnique');
    expect(servicesError?.children?.length).toBeGreaterThan(0);
  });

  it('rejects a service array larger than MAX_SERVICES', async () => {
    const services = Array.from({ length: MAX_SERVICES + 1 }, (_, index) => ({
      serviceId: `550e8400-e29b-41d4-a716-${index
        .toString()
        .padStart(12, '0')}`,
      quantity: 1,
    }));
    const dto = plainToInstance(EstimateBookingDto, {
      boxesCount: 5,
      services,
    });

    const errors = await validate(dto);
    const servicesError = errors.find((error) => error.property === 'services');

    expect(servicesError?.constraints).toHaveProperty('arrayMaxSize');
  });

  it('validates service quantity as a positive integer', async () => {
    const dto = plainToInstance(EstimateBookingServiceDto, {
      serviceId: '550e8400-e29b-41d4-a716-446655440000',
      quantity: 1.5,
    });

    const errors = await validate(dto);

    expect(errors.map((error) => error.property)).toContain('quantity');
  });
});
