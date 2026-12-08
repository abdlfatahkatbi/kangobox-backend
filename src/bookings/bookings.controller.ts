import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { CreateBookingDto } from './dto/create-booking.dto';
import { EstimateBookingDto } from './dto/estimate-booking.dto';
import { QueryBookingsDto } from './dto/query-bookings.dto';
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
    summary: 'Estimate booking cost',
    description:
      'Public endpoint; authentication is not required. Calculates the current box rental price × boxesCount plus each active service price × quantity. Prices are read from the database, and no records are created. To include a service, first copy its ID from GET /services.',
  })
  @ApiBody({
    type: EstimateBookingDto,
    schema: {
      example: {
        boxesCount: 3,
        services: [],
      },
    },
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
            boxRentalPrice: { type: 'string', example: '10.00' },
            boxesCost: { type: 'string', example: '30.00' },
            servicesTotal: { type: 'string', example: '0.00' },
            estimatedTotal: { type: 'string', example: '30.00' },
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
      },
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
  @ApiOperation({
    summary: 'Create a booking for the authenticated customer',
    description:
      'Authorize with the accessToken of a CUSTOMER account. Creates the order, selected services with their prices at booking time, and boxes in one transaction. scheduledAt is the moving appointment; pickupScheduledAt is the optional empty-box pickup appointment. Save the orderNumber from the response for tracking. Use service IDs from GET /services.',
  })
  @ApiBody({
    type: CreateBookingDto,
    schema: {
      example: {
        customerName: 'Ahmad Al-Ali',
        customerPhone: '+963912345678',
        pickupAddress: '12 Example Street',
        dropoffAddress: '34 Sample Avenue',
        pickupFloor: 2,
        dropoffFloor: 0,
        roomsCount: 2,
        boxesCount: 3,
        pickupScheduledAt: '2030-06-14T08:00:00.000Z',
        scheduledAt: '2030-06-15T08:00:00.000Z',
        services: [],
      },
    },
  })
  create(
    @Body() dto: CreateBookingDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.bookingsService.create(dto, user.id);
  }

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.CUSTOMER)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'List the authenticated customer orders',
    description:
      'Returns only the bookings owned by the token subject. Guest and role-scoped accounts are rejected.',
  })
  @ApiOkResponse({ description: 'Paginated customer bookings.' })
  listMine(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryBookingsDto,
  ) {
    return this.bookingsService.listMine(user.id, query);
  }

  @Get(':orderNumber/tracking')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.CUSTOMER)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Live tracking snapshot of a booking',
    description:
      'Authorize with the accessToken of the CUSTOMER who owns the booking (404 otherwise). Returns the pickup and dropoff coordinates and, only while executionStage is ON_THE_WAY, the latest mover position (moverLocation is null otherwise). Call it once to draw the map, then receive live updates over WebSocket: connect to namespace /tracking with auth { token: accessToken }, emit "subscribe" with { orderNumber } and listen to the "location" and "stage" events. If WebSocket is unavailable, poll this endpoint every 5 seconds while ON_THE_WAY.',
  })
  @ApiParam({
    name: 'orderNumber',
    description: 'Order number returned by POST /bookings.',
    example: 'KGB-62C97F1DB3E1C5525F11CE6F6096373F',
  })
  @ApiOkResponse({
    description: 'Tracking snapshot (inside the standard data envelope).',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        message: { type: 'string', example: 'Request completed successfully' },
        data: {
          type: 'object',
          properties: {
            orderNumber: {
              type: 'string',
              example: 'KGB-62C97F1DB3E1C5525F11CE6F6096373F',
            },
            executionStage: { type: 'string', example: 'ON_THE_WAY' },
            pickup: {
              nullable: true,
              type: 'object',
              properties: {
                latitude: { type: 'number', example: 36.1955 },
                longitude: { type: 'number', example: 37.1315 },
              },
            },
            dropoff: {
              nullable: true,
              type: 'object',
              properties: {
                latitude: { type: 'number', example: 36.2085 },
                longitude: { type: 'number', example: 37.1475 },
              },
            },
            moverLocation: {
              nullable: true,
              type: 'object',
              properties: {
                latitude: { type: 'number', example: 36.2 },
                longitude: { type: 'number', example: 37.14 },
                updatedAt: {
                  type: 'string',
                  format: 'date-time',
                  example: '2026-12-08T10:00:00.000Z',
                },
              },
            },
          },
        },
      },
    },
  })
  @ApiNotFoundResponse({
    description: 'Unknown order, or the booking belongs to another customer.',
  })
  trackMine(
    @Param('orderNumber') orderNumber: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.bookingsService.trackMine(orderNumber, user.id);
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.CUSTOMER)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Read one booking owned by the customer',
    description:
      'Returns 404 when the booking does not exist or belongs to another customer.',
  })
  @ApiOkResponse({ description: 'Booking details.' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.bookingsService.findOneMine(id, user.id);
  }
}
