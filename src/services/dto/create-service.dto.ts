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
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsOptional()
  @IsString()
  description?: string | null;

  @IsOptional()
  @IsUrl({ require_protocol: true })
  thumbnailUrl?: string | null;

  @Transform(({ value }) => {
    if (typeof value === 'number') return value.toString();
    return typeof value === 'string' ? value.trim() : value;
  })
  @Matches(/^(?=.*[1-9])\d{1,8}(?:\.\d{1,2})?$/)
  price!: string;

  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  pricingUnit?: string;
}
