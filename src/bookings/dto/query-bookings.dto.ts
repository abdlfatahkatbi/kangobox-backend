import { ApiPropertyOptional } from '@nestjs/swagger';
import { ExecutionStage, MoverDecision } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';

/**
 * Pagination and filters for the authenticated customer's booking list.
 * Every query is scoped to `customerId = <token subject>` in the service.
 */
export class QueryBookingsDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;

  @ApiPropertyOptional({ enum: ExecutionStage, description: 'Filter by execution stage.' })
  @IsOptional()
  @IsEnum(ExecutionStage)
  stage?: ExecutionStage;

  @ApiPropertyOptional({ enum: MoverDecision, description: 'Filter by mover decision.' })
  @IsOptional()
  @IsEnum(MoverDecision)
  decision?: MoverDecision;
}
