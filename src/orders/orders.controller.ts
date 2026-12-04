import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { AssignMoverDto } from './dto/assign-mover.dto';
import { QueryOrdersDto } from './dto/query-orders.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { UpdateAdminOrderStageDto } from './dto/update-admin-order-stage.dto';
import { OrdersService } from './orders.service';

interface AuthenticatedAdmin {
  id: string;
}

@ApiTags('Admin - Orders')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('admin/orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get()
  @ApiOperation({
    summary: 'List and filter orders',
    description:
      'ADMIN only. Returns paginated orders. Filters can be combined; use the orderNumber from POST /bookings to find a booking.',
  })
  listOrders(@Query() query: QueryOrdersDto) {
    return this.ordersService.listOrders(query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get order details and stage history',
    description:
      'ADMIN only. The id is the internal order UUID, not the public orderNumber. Returns customer and assigned mover details, services, boxes, and stage history in chronological order.',
  })
  @ApiParam({
    name: 'id',
    description: 'Internal order UUID returned by the admin order list.',
    example: '838cbdd4-806a-442b-b3e6-fdf02f1d0df1',
  })
  getOrderById(@Param('id', ParseUUIDPipe) id: string) {
    return this.ordersService.getOrderById(id);
  }

  @Patch(':id/assign-mover')
  @ApiOperation({
    summary: 'Assign an active mover to a pending order',
    description:
      'ADMIN only. The mover account must be active and the order decision must be PENDING. Copy the order ID from the order list and the moverId from GET /admin/movers.',
  })
  @ApiParam({
    name: 'id',
    description: 'Internal order UUID, not the public order number.',
    example: '838cbdd4-806a-442b-b3e6-fdf02f1d0df1',
  })
  @ApiBody({
    type: AssignMoverDto,
    schema: {
      example: { moverId: '9b03a836-8d75-4bbc-8ac7-8cb638e3c04b' },
    },
  })
  assignMover(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignMoverDto,
  ) {
    return this.ordersService.assignMover(id, dto);
  }

  @Patch(':id/stage')
  @ApiOperation({
    summary: 'Correct an order stage with an audit reason',
    description:
      'ADMIN only, for an accepted order. Provide a non-empty reason (up to 500 characters); it is saved with the previous and new stages in the audit log. Box statuses are updated in the same transaction.',
  })
  @ApiParam({
    name: 'id',
    description: 'Internal order UUID, not the public order number.',
    example: '838cbdd4-806a-442b-b3e6-fdf02f1d0df1',
  })
  @ApiBody({
    type: UpdateAdminOrderStageDto,
    schema: {
      example: {
        stage: 'PACKING',
        reason: 'Correcting a stage entered incorrectly.',
      },
    },
  })
  overrideOrderStage(
    @CurrentUser() admin: AuthenticatedAdmin,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAdminOrderStageDto,
  ) {
    return this.ordersService.overrideOrderStage(id, admin.id, dto);
  }
}
