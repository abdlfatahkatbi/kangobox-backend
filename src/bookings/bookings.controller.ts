import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { CreateBookingDto } from './dto/create-booking.dto';
import { EstimateBookingDto } from './dto/estimate-booking.dto';
import { BookingsService } from './bookings.service';

interface AuthenticatedUser {
  id: string;
}

@ApiTags('Bookings')
@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Post('estimate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Estimate booking cost without authentication',
    description:
      'Public endpoint. Calculates an estimate using current database prices and does not create or modify records.',
  })
  @ApiOkResponse({
    description: 'Estimated booking costs.',
    schema: {
      type: 'object',
      properties: {
        boxRentalPrice: { type: 'string', example: '10.00' },
        boxesCost: { type: 'string', example: '50.00' },
        servicesTotal: { type: 'string', example: '25.00' },
        estimatedTotal: { type: 'string', example: '75.00' },
        services: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              serviceId: { type: 'string', format: 'uuid' },
              serviceName: { type: 'string', example: 'Packing Service' },
              quantity: { type: 'integer', example: 2 },
              unitPrice: { type: 'string', example: '12.50' },
              total: { type: 'string', example: '25.00' },
            },
            required: [
              'serviceId',
              'serviceName',
              'quantity',
              'unitPrice',
              'total',
            ],
          },
        },
      },
      required: [
        'boxRentalPrice',
        'boxesCost',
        'servicesTotal',
        'estimatedTotal',
        'services',
      ],
    },
  })
  @ApiBadRequestResponse({ description: 'The estimate request is invalid.' })
  @ApiResponse({
    status: HttpStatus.SERVICE_UNAVAILABLE,
    description: 'Pricing is currently unavailable.',
  })
  estimate(@Body() dto: EstimateBookingDto) {
    return this.bookingsService.estimate(dto);
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.CUSTOMER)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a booking for the authenticated customer' })
  create(
    @Body() dto: CreateBookingDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.bookingsService.create(dto, user.id);
  }
}
