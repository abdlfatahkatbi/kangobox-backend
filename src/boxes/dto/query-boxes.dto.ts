import { BoxStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';

export class QueryBoxesDto {
  @ApiPropertyOptional({
    default: 1,
    minimum: 1,
    description: 'One-based page number.',
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({
    default: 20,
    minimum: 1,
    maximum: 100,
    description: 'Number of boxes per page.',
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;

  @ApiPropertyOptional({
    enum: BoxStatus,
    description: 'Return only boxes in this status.',
    example: BoxStatus.PACKED,
  })
  @IsOptional()
  @IsEnum(BoxStatus)
  status?: BoxStatus;
}
