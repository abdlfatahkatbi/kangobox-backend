import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

export class SetMoverStatusDto {
  @ApiProperty({ example: false })
  @IsBoolean()
  isActive: boolean;
}
