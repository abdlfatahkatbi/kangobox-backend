import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import { UpdatePricingDto } from './dto/update-pricing.dto.js';
import { PricingService } from './pricing.service.js';

@ApiTags('Admin pricing')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('admin/pricing')
export class AdminPricingController {
  constructor(private readonly pricingService: PricingService) {}

  @Get()
  @ApiOperation({
    summary: 'Get the current box rental price',
    description:
      'ADMIN only. Returns the current fixed rental price per box, used for cost estimates and new bookings.',
  })
  @ApiOkResponse({
    description: 'The response uses the standard success/message/data envelope.',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        message: { type: 'string', example: 'Request completed successfully' },
        data: {
          type: 'object',
          properties: {
            id: { type: 'string', example: 'default' },
            boxRentalPrice: { type: 'string', example: '50.00' },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
          },
        },
      },
    },
  })
  @ApiNotFoundResponse({ description: 'Pricing has not been configured yet.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is required.' })
  @ApiForbiddenResponse({ description: 'ADMIN role is required.' })
  getPricing() {
    return this.pricingService.getPricing();
  }

  @Patch()
  @ApiOperation({
    summary: 'Set or update the box rental price',
    description:
      'ADMIN only. Sets the fixed rental price per box. Enter a positive number with no more than two decimal places. Existing order prices are not changed.',
  })
  @ApiBody({
    type: UpdatePricingDto,
    schema: { example: { boxRentalPrice: '50.00' } },
  })
  @ApiOkResponse({
    description: 'The response uses the standard success/message/data envelope.',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        message: { type: 'string', example: 'Request completed successfully' },
        data: {
          type: 'object',
          properties: {
            id: { type: 'string', example: 'default' },
            boxRentalPrice: { type: 'string', example: '50.00' },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
          },
        },
      },
    },
  })
  @ApiBadRequestResponse({ description: 'The rental price is invalid.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is required.' })
  @ApiForbiddenResponse({ description: 'ADMIN role is required.' })
  updatePricing(@Body() dto: UpdatePricingDto) {
    return this.pricingService.updatePricing(dto);
  }
}
