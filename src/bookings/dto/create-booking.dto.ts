import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { OptionalCoordinate } from '../../common/decorators/coordinate.decorator';
import { MAX_BOXES, MAX_SERVICES } from './booking-limits';

export class CreateBookingServiceDto {
  @ApiProperty({ format: 'uuid' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsUUID()
  serviceId!: string;

  @ApiProperty({ minimum: 1, example: 2 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  quantity!: number;
}

export class CreateBookingDto {
  @ApiProperty({ example: 'Ahmad Al-Ali', maxLength: 80 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  customerName!: string;

  @ApiProperty({ example: '+963912345678' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Matches(/^\+?[0-9]{8,15}$/, {
    message: 'customerPhone must be a valid phone number (8 to 15 digits)',
  })
  customerPhone!: string;

  @ApiProperty({ example: '12 Example Street' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  pickupAddress!: string;

  @ApiProperty({ example: '34 Sample Avenue' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  dropoffAddress!: string;

  @ApiPropertyOptional({ minimum: 0, example: 2 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2147483647)
  pickupFloor?: number | null;

  @ApiPropertyOptional({ minimum: 0, example: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2147483647)
  dropoffFloor?: number | null;

  @ApiPropertyOptional({ minimum: 1, example: 3 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2147483647)
  roomsCount?: number | null;

  @ApiProperty({ minimum: 1, maximum: MAX_BOXES, example: 5 })
  @IsInt()
  @Min(1)
  @Max(MAX_BOXES)
  boxesCount!: number;

  @OptionalCoordinate(
    'latitude',
    'pickupLongitude',
    36.1955,
    'GPS latitude of the pickup location (-90 to 90).',
  )
  pickupLatitude?: number | null;

  @OptionalCoordinate(
    'longitude',
    'pickupLatitude',
    37.1315,
    'GPS longitude of the pickup location (-180 to 180).',
  )
  pickupLongitude?: number | null;

  @OptionalCoordinate(
    'latitude',
    'dropoffLongitude',
    36.2085,
    'GPS latitude of the dropoff location (-90 to 90).',
  )
  dropoffLatitude?: number | null;

  @OptionalCoordinate(
    'longitude',
    'dropoffLatitude',
    37.1475,
    'GPS longitude of the dropoff location (-180 to 180).',
  )
  dropoffLongitude?: number | null;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsDateString()
  pickupScheduledAt?: string | null;

  @ApiProperty({ format: 'date-time', example: '2026-12-12T08:00:00.000Z' })
  @IsDateString()
  scheduledAt!: string;

  @ApiPropertyOptional({
    type: [CreateBookingServiceDto],
    maxItems: MAX_SERVICES,
    description: `Optional services; use an empty array when none are selected (maximum ${MAX_SERVICES}).`,
  })
  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(MAX_SERVICES)
  @ArrayUnique((service: CreateBookingServiceDto) => service?.serviceId)
  @ValidateNested({ each: true })
  @Type(() => CreateBookingServiceDto)
  services?: CreateBookingServiceDto[];
}
