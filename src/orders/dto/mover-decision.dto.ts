import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MoverDecision } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

/**
 * Validates a mover's one-time accept or reject decision.
 */
export class MoverDecisionDto {
  @ApiProperty({
    enum: [MoverDecision.ACCEPTED, MoverDecision.REJECTED],
    example: MoverDecision.ACCEPTED,
  })
  @IsIn([MoverDecision.ACCEPTED, MoverDecision.REJECTED])
  decision: MoverDecision;

  @ApiPropertyOptional({
    example: 'Unable to complete the move on the scheduled date.',
    maxLength: 500,
    description: 'Required only when decision is REJECTED.',
  })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  rejectionReason?: string;
}
