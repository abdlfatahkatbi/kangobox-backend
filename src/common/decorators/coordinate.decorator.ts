import { applyDecorators } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsNumber, Max, Min, ValidateIf } from 'class-validator';

/**
 * Optional GPS coordinate that must be sent together with its pair: if either
 * the latitude or the longitude of a point is provided, both are validated.
 */
export function OptionalCoordinate(
  kind: 'latitude' | 'longitude',
  pairedField: string,
  example: number,
  description: string,
) {
  const limit = kind === 'latitude' ? 90 : 180;
  return applyDecorators(
    ApiPropertyOptional({
      type: Number,
      minimum: -limit,
      maximum: limit,
      example,
      description: `${description} Send it together with ${pairedField}.`,
    }),
    ValidateIf(
      (object: Record<string, unknown>, value: unknown) =>
        value != null || object[pairedField] != null,
    ),
    IsNumber(
      { allowNaN: false, allowInfinity: false },
      { message: `${kind} must be a number` },
    ),
    Min(-limit, { message: `${kind} must not be less than -${limit}` }),
    Max(limit, { message: `${kind} must not be greater than ${limit}` }),
  );
}
