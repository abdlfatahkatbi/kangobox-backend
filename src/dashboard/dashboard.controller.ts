import { Controller, Get, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { DashboardService } from './dashboard.service';

@ApiTags('Admin - Dashboard')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('admin/dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get()
  @ApiOperation({
    summary: 'Get admin dashboard overview',
    description:
      'ADMIN only. Returns total orders and counts by mover decision, execution-stage counts for accepted orders, and active/inactive customer and mover counts.',
  })
  @ApiOkResponse({
    description:
      'Dashboard summary in the standard success/message/data response envelope.',
    schema: {
      example: {
        success: true,
        message: 'Request completed successfully',
        data: {
          orders: {
            total: 25,
            byDecision: { PENDING: 7, ACCEPTED: 15, REJECTED: 3 },
            byExecutionStage: {
              NOT_STARTED: 5,
              PACKING: 4,
              ON_THE_WAY: 3,
              DELIVERED: 6,
            },
          },
          customers: { total: 120, active: 118, inactive: 2 },
          movers: { total: 12, active: 10, inactive: 2 },
        },
      },
    },
  })
  getOverview() {
    return this.dashboardService.getOverview();
  }
}
