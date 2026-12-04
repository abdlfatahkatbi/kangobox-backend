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
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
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
  @ApiOperation({
    summary: 'Create an admin account',
    description:
      'ADMIN only. Creates an additional admin account with the supplied initial password. The response does not include the password hash or session tokens.',
  })
  @ApiBody({
    type: CreateAdminDto,
    schema: {
      example: {
        fullName: 'Sara Admin',
        email: 'sara@example.com',
        phone: '+963912345679',
        password: 'StrongPass1!',
      },
    },
  })
  createAdmin(@Body() dto: CreateAdminDto) {
    return this.usersService.createAdmin(dto);
  }

  @Get()
  @ApiOperation({
    summary: 'List admin accounts',
    description:
      'ADMIN only. Omit isActive to list all accounts, or use true/false to filter by status. Password hashes and session data are not returned.',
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
  @ApiOperation({
    summary: 'Activate or deactivate another admin account',
    description:
      'ADMIN only. Send isActive=true to activate or false to deactivate the account. An admin cannot deactivate their own account.',
  })
  @ApiParam({
    name: 'id',
    description: 'Admin account UUID returned by GET /admin/admins.',
    example: '9b03a836-8d75-4bbc-8ac7-8cb638e3c04b',
  })
  @ApiBody({
    type: SetMoverStatusDto,
    examples: {
      deactivate: { summary: 'Deactivate account', value: { isActive: false } },
      activate: { summary: 'Activate account', value: { isActive: true } },
    },
  })
  setAdminActiveStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetMoverStatusDto,
    @CurrentUser() admin: AuthenticatedAdmin,
  ) {
    return this.usersService.setAdminActiveStatus(id, dto.isActive, admin.id);
  }
}
