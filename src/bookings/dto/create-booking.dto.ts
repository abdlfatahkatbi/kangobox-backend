import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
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

  @ApiProperty({ minimum: 1, example: 5 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  boxesCount!: number;

  @ApiPropertyOptional({ minimum: 1, example: 7 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2147483647)
  rentalDuration?: number | null;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsDateString()
  pickupScheduledAt?: string | null;

  @ApiProperty({ format: 'date-time', example: '2026-12-12T08:00:00.000Z' })
  @IsDateString()
  scheduledAt!: string;

  @ApiPropertyOptional({
    type: [CreateBookingServiceDto],
    description:
      'Optional services; use an empty array when none are selected.',
  })
  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayUnique((service: CreateBookingServiceDto) => service?.serviceId)
  @ValidateNested({ each: true })
  @Type(() => CreateBookingServiceDto)
  services?: CreateBookingServiceDto[];
}
