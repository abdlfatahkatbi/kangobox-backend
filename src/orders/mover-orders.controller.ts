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
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { MoverDecisionDto } from './dto/mover-decision.dto';
import { QueryMoverOrdersDto } from './dto/query-mover-orders.dto';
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
    summary: 'List orders assigned to the authenticated mover',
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
    summary: 'Advance an accepted assigned order to its next execution stage',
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
}
