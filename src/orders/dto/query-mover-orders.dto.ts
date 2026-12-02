import { ApiPropertyOptional } from '@nestjs/swagger';
import { ExecutionStage, MoverDecision } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';

/**
 * Validates pagination and optional lifecycle filters for a mover's assigned orders.
 */
export class QueryMoverOrdersDto {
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
}
