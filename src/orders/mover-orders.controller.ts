import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { MoverDecisionDto } from './dto/mover-decision.dto';
import { QueryMoverOrdersDto } from './dto/query-mover-orders.dto';
import { UpdateMoverLocationDto } from './dto/update-mover-location.dto';
import { UpdateMoverOrderStageDto } from './dto/update-mover-order-stage.dto';
import { OrdersService } from './orders.service';

interface AuthenticatedMover {
  id: string;
  role: UserRole;
}

/**
 * Exposes order-list and decision endpoints only to authenticated movers.
 */
@ApiTags('Mover - Orders')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.MOVER)
@Controller('mover/orders')
export class MoverOrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  /**
   * Lists only the orders assigned to the authenticated mover.
   */
  @Get()
  @ApiOperation({
    summary: 'List orders assigned to the current mover',
    description:
      'Authenticated movers only. Returns orders assigned to the current mover. Filter by decision or execution stage and paginate the results.',
  })
  listMyOrders(
    @CurrentUser() mover: AuthenticatedMover,
    @Query() query: QueryMoverOrdersDto,
  ) {
    return this.ordersService.listMoverOrders(mover.id, query);
  }

  /**
   * Records an accept or reject decision for an order assigned to the mover.
   */
  @Post(':id/decision')
  @ApiOperation({
    summary: 'Accept or reject an assigned order',
    description:
      'Only the assigned mover can decide a PENDING order, and the decision can be recorded only once. Include rejectionReason when decision is REJECTED; do not include a reason when it is ACCEPTED.',
  })
  @ApiParam({
    name: 'id',
    description: 'Internal order UUID returned by GET /mover/orders.',
    example: '838cbdd4-806a-442b-b3e6-fdf02f1d0df1',
  })
  @ApiBody({
    type: MoverDecisionDto,
    examples: {
      accept: {
        summary: 'Accept the assigned order',
        value: { decision: 'ACCEPTED' },
      },
      reject: {
        summary: 'Reject with a reason',
        value: {
          decision: 'REJECTED',
          rejectionReason: 'Unavailable on the scheduled date.',
        },
      },
    },
  })
  decideOrder(
    @CurrentUser() mover: AuthenticatedMover,
    @Param('id', ParseUUIDPipe) orderId: string,
    @Body() dto: MoverDecisionDto,
  ) {
    return this.ordersService.decideMoverOrder(orderId, mover.id, dto);
  }

  /**
   * Advances an accepted assigned order by exactly one execution stage.
   */
  @Patch(':id/stage')
  @ApiOperation({
    summary: 'Advance to the next execution stage',
    description:
      'Available to the mover assigned to an accepted order. Advance one step at a time in this order: NOT_STARTED, PACKING, ON_THE_WAY, then DELIVERED. Send a separate request for each stage; box statuses are updated atomically.',
  })
  @ApiParam({
    name: 'id',
    description: 'Internal order UUID returned by GET /mover/orders.',
    example: '838cbdd4-806a-442b-b3e6-fdf02f1d0df1',
  })
  @ApiBody({
    type: UpdateMoverOrderStageDto,
    schema: { example: { stage: 'PACKING' } },
  })
  updateOrderStage(
    @CurrentUser() mover: AuthenticatedMover,
    @Param('id', ParseUUIDPipe) orderId: string,
    @Body() dto: UpdateMoverOrderStageDto,
  ) {
    return this.ordersService.updateMoverOrderStage(
      orderId,
      mover.id,
      dto.stage,
    );
  }

  /**
   * Reports the mover's current GPS position for live tracking.
   */
  @Patch(':id/location')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @ApiOperation({
    summary: 'Report the mover location during the trip',
    description:
      'Only the mover assigned to the order, and only while the accepted order is ON_THE_WAY (otherwise 409). Stores the latest position and pushes it immediately to customers and admins watching the order over WebSocket (namespace /tracking, event "location"). Recommended update rate: one request every 5 seconds while ON_THE_WAY (at most 30 requests per minute are accepted).',
  })
  @ApiParam({
    name: 'id',
    description: 'Internal order UUID returned by GET /mover/orders.',
    example: '838cbdd4-806a-442b-b3e6-fdf02f1d0df1',
  })
  @ApiBody({
    type: UpdateMoverLocationDto,
    schema: { example: { latitude: 33.512, longitude: 36.277 } },
  })
  @ApiOkResponse({
    description: 'The stored position (inside the standard data envelope).',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        message: { type: 'string', example: 'Request completed successfully' },
        data: {
          type: 'object',
          properties: {
            latitude: { type: 'number', example: 33.512 },
            longitude: { type: 'number', example: 36.277 },
            updatedAt: {
              type: 'string',
              format: 'date-time',
              example: '2026-12-08T10:00:00.000Z',
            },
          },
        },
      },
    },
  })
  @ApiNotFoundResponse({
    description: 'The order does not exist or is not assigned to this mover.',
  })
  @ApiConflictResponse({
    description: 'The order is not ON_THE_WAY (or was not accepted).',
  })
  updateLocation(
    @CurrentUser() mover: AuthenticatedMover,
    @Param('id', ParseUUIDPipe) orderId: string,
    @Body() dto: UpdateMoverLocationDto,
  ) {
    return this.ordersService.updateMoverLocation(orderId, mover.id, dto);
  }
}
