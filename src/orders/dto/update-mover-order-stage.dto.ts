import { ApiProperty } from '@nestjs/swagger';
import { ExecutionStage } from '@prisma/client';
import { IsIn } from 'class-validator';

const nextExecutionStages = [
  ExecutionStage.PACKING,
  ExecutionStage.ON_THE_WAY,
  ExecutionStage.DELIVERED,
] as const;

/**
 * Validates the next execution stage a mover may request for an assigned order.
 */
export class UpdateMoverOrderStageDto {
  @ApiProperty({
    enum: nextExecutionStages,
    example: ExecutionStage.PACKING,
  })
  @IsIn(nextExecutionStages)
  stage: (typeof nextExecutionStages)[number];
}
