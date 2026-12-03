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
  ApiOperation,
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
  @ApiOperation({ summary: 'List and filter orders' })
  listOrders(@Query() query: QueryOrdersDto) {
    return this.ordersService.listOrders(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get order details' })
  getOrderById(@Param('id', ParseUUIDPipe) id: string) {
    return this.ordersService.getOrderById(id);
  }

  @Patch(':id/assign-mover')
  @ApiOperation({
    summary: 'Assign or reassign an active mover to a pending order',
  })
  assignMover(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignMoverDto,
  ) {
    return this.ordersService.assignMover(id, dto);
  }

  @Patch(':id/stage')
  @ApiOperation({
    summary: 'Correct an accepted order stage with an audited reason',
  })
  overrideOrderStage(
    @CurrentUser() admin: AuthenticatedAdmin,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAdminOrderStageDto,
  ) {
    return this.ordersService.overrideOrderStage(id, admin.id, dto);
  }
}
