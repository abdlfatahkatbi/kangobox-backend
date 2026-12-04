import {
  BadRequestException,
  Controller,
  Get,
  Query,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { UsersService } from './users.service';

@ApiTags('Admin - Customers')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('admin/customers')
export class CustomersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @ApiOperation({
    summary: 'List customer accounts',
    description:
      'ADMIN only. Returns customer name, email, phone, account status, and creation date. Omit isActive to list all customers, or use true/false to filter by status. Password hashes and session data are not returned.',
  })
  @ApiQuery({
    name: 'isActive',
    required: false,
    enum: ['true', 'false'],
    description: 'Optionally filter customers by account status.',
  })
  @ApiOkResponse({
    description:
      'Customer accounts with safe profile fields only; password hashes and session data are excluded.',
  })
  listCustomers(@Query('isActive') isActive?: string) {
    if (isActive === undefined) {
      return this.usersService.listCustomers();
    }

    if (isActive !== 'true' && isActive !== 'false') {
      throw new BadRequestException('isActive must be true or false');
    }

    return this.usersService.listCustomers(isActive === 'true');
  }
}
