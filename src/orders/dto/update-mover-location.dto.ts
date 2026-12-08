import { ApiProperty } from '@nestjs/swagger';
import { IsNumber, Max, Min } from 'class-validator';

export class UpdateMoverLocationDto {
  @ApiProperty({
    type: Number,
    minimum: -90,
    maximum: 90,
    example: 33.512,
    description: 'Current GPS latitude of the mover.',
  })
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(-90)
  @Max(90)
  latitude!: number;

  @ApiProperty({
    type: Number,
    minimum: -180,
    maximum: 180,
    example: 36.277,
    description: 'Current GPS longitude of the mover.',
  })
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(-180)
  @Max(180)
  longitude!: number;
}
