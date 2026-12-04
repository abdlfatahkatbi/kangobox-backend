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
  @ApiPropertyOptional({
    type: Number,
    default: 1,
    minimum: 1,
    description: 'One-based page number.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({
    type: Number,
    default: 20,
    minimum: 1,
    maximum: 100,
    description: 'Maximum number of orders to return on this page.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;

  @ApiPropertyOptional({
    enum: MoverDecision,
    example: MoverDecision.PENDING,
    description: 'Filter by mover decision.',
  })
  @IsOptional()
  @IsEnum(MoverDecision)
  moverDecision?: MoverDecision;

  @ApiPropertyOptional({
    enum: ExecutionStage,
    example: ExecutionStage.PACKING,
    description: 'Filter by current execution stage.',
  })
  @IsOptional()
  @IsEnum(ExecutionStage)
  executionStage?: ExecutionStage;

  @ApiPropertyOptional({
    example: 'KGB-62C97F1DB3E1C5525F11CE6F6096373F',
    description: 'Case-insensitive partial match on the public order number.',
  })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  orderNumber?: string;
}
