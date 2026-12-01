import { Transform } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Matches } from 'class-validator';

export class UpdatePricingDto {
  @ApiProperty({
    type: Number,
    example: 50,
    description:
      'Fixed rental price per box. Must be positive and have at most two decimal places.',
  })
  @Transform(({ value }) => {
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value.toString();
    }

    return typeof value === 'string' ? value.trim() : value;
  })
  @IsString({ message: 'boxRentalPrice must be a number.' })
  @IsNotEmpty({ message: 'boxRentalPrice is required.' })
  @Matches(/^(?=.*[1-9])(?:0|[1-9]\d{0,7})(?:\.\d{1,2})?$/, {
    message:
      'boxRentalPrice must be greater than zero, fit Decimal(10, 2), and have at most two decimal places.',
  })
  boxRentalPrice!: string;
}
