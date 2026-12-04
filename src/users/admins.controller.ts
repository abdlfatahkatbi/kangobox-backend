import {
  BadRequestException,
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
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { CreateAdminDto } from './dto/create-admin.dto';
import { SetMoverStatusDto } from './dto/set-mover-status.dto';
import { UsersService } from './users.service';

interface AuthenticatedAdmin {
  id: string;
}

@ApiTags('Admin - Admin Accounts')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('admin/admins')
export class AdminsController {
  constructor(private readonly usersService: UsersService) {}

  @Post()
  @ApiOperation({ summary: 'Create an admin account' })
  createAdmin(@Body() dto: CreateAdminDto) {
    return this.usersService.createAdmin(dto);
  }

  @Get()
  @ApiOperation({
    summary: 'List admin accounts, optionally filtered by status',
  })
  listAdmins(@Query('isActive') isActive?: string) {
    if (isActive === undefined) {
      return this.usersService.listAdmins();
    }

    if (isActive !== 'true' && isActive !== 'false') {
      throw new BadRequestException('isActive must be true or false');
    }

    return this.usersService.listAdmins(isActive === 'true');
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Activate or deactivate an admin account' })
  setAdminActiveStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetMoverStatusDto,
    @CurrentUser() admin: AuthenticatedAdmin,
  ) {
    return this.usersService.setAdminActiveStatus(id, dto.isActive, admin.id);
  }
}
