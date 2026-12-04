import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  ValidateIf,
} from 'class-validator';

export class CreateServiceDto {
  @ApiProperty({ example: 'Fragile Items Packing', maxLength: 100 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({
    example: 'Protective wrapping for glassware and electronics',
  })
  @IsOptional()
  @IsString()
  description?: string | null;

  @ApiPropertyOptional({
    example: 'https://example.com/fragile-packing.jpg',
  })
  @IsOptional()
  @IsUrl({ require_protocol: true })
  thumbnailUrl?: string | null;

  @ApiProperty({
    type: String,
    example: '15.00',
    description: 'Positive catalog price with up to two decimal places.',
  })
  @Transform(({ value }) => {
    if (typeof value === 'number') return value.toString();
    return typeof value === 'string' ? value.trim() : value;
  })
  @Matches(/^(?=.*[1-9])\d{1,8}(?:\.\d{1,2})?$/)
  price!: string;

  @ApiPropertyOptional({ example: 'FIXED' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  pricingUnit?: string;
}
