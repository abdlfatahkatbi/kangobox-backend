import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ExecutionStage, MoverDecision } from '@prisma/client';

export class QueryOrdersDto {
  @ApiPropertyOptional({ type: Number, default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({ type: Number, default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;

  @ApiPropertyOptional({ enum: MoverDecision })
  @IsOptional()
  @IsEnum(MoverDecision)
  moverDecision?: MoverDecision;

  @ApiPropertyOptional({ enum: ExecutionStage })
  @IsOptional()
  @IsEnum(ExecutionStage)
  executionStage?: ExecutionStage;

  @ApiPropertyOptional({ example: 'KG-2026-000001' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  orderNumber?: string;
}
