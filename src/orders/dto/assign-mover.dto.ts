import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class AssignMoverDto {
  @ApiProperty({ example: '9b03a836-8d75-4bbc-8ac7-8cb638e3c04b' })
  @IsUUID()
  moverId: string;
}
