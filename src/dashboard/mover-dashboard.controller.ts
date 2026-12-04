import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { QueryMoverOrdersDto } from '../orders/dto/query-mover-orders.dto';
import { DashboardService } from './dashboard.service';

interface AuthenticatedMover {
  id: string;
}

@ApiTags('Mover - Dashboard')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.MOVER)
@Controller('mover/dashboard')
export class MoverDashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get()
  @ApiOperation({
    summary: 'Get the current mover dashboard',
    description:
      'MOVER only. Returns summary counts and a paginated list of orders assigned to the authenticated mover. Use POST /mover/orders/{id}/decision to accept or reject a pending order, and PATCH /mover/orders/{id}/stage to advance an accepted order.',
  })
  @ApiOkResponse({
    description:
      'Assigned-order summary and page of assigned orders in the standard success/message/data response envelope.',
    schema: {
      example: {
        success: true,
        message: 'Request completed successfully',
        data: {
          summary: {
            assignedOrders: 8,
            byDecision: { PENDING: 2, ACCEPTED: 5, REJECTED: 1 },
            byExecutionStage: {
              NOT_STARTED: 2,
              PACKING: 1,
              ON_THE_WAY: 1,
              DELIVERED: 1,
            },
          },
          orders: {
            items: [{ id: 'order-uuid', orderNumber: 'KGB-EXAMPLE' }],
            pagination: { page: 1, limit: 20, total: 8, totalPages: 1 },
          },
        },
      },
    },
  })
  getOverview(
    @CurrentUser() mover: AuthenticatedMover,
    @Query() query: QueryMoverOrdersDto,
  ) {
    return this.dashboardService.getMoverOverview(mover.id, query);
  }
}
