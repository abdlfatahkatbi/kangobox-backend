import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsUUID,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { MAX_BOXES, MAX_SERVICES } from './booking-limits';

export { MAX_BOXES, MAX_SERVICES } from './booking-limits';

export class EstimateBookingServiceDto {
  @ApiProperty({ format: 'uuid' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsUUID()
  serviceId!: string;

  @ApiProperty({ type: 'integer', minimum: 1, example: 2 })
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  quantity!: number;
}

export class EstimateBookingDto {
  @ApiProperty({
    type: 'integer',
    minimum: 1,
    maximum: MAX_BOXES,
    example: 5,
  })
  @IsInt()
  @Min(1)
  @Max(MAX_BOXES)
  boxesCount!: number;

  @ApiPropertyOptional({
    type: [EstimateBookingServiceDto],
    maxItems: MAX_SERVICES,
    description: 'Optional services; omit or pass an empty array for none.',
  })
  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(MAX_SERVICES)
  @ArrayUnique((service: EstimateBookingServiceDto) => service?.serviceId)
  @ValidateNested({ each: true })
  @Type(() => EstimateBookingServiceDto)
  services?: EstimateBookingServiceDto[];
}
