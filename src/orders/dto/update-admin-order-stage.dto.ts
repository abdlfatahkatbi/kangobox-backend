import { Transform } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';
import { ExecutionStage } from '@prisma/client';
import { IsEnum, IsString, MaxLength, MinLength } from 'class-validator';

export class UpdateAdminOrderStageDto {
  @ApiProperty({ enum: ExecutionStage, example: ExecutionStage.PACKING })
  @IsEnum(ExecutionStage)
  stage: ExecutionStage;

  @ApiProperty({
    example: 'Correcting a stage entered incorrectly by the mover.',
    maxLength: 500,
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason: string;
}
