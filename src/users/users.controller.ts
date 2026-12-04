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
import { UserRole } from '@prisma/client';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { CreateMoverDto } from './dto/create-mover.dto';
import { SetMoverStatusDto } from './dto/set-mover-status.dto';
import { UsersService } from './users.service';

@ApiTags('Admin - Movers')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('admin/movers')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post()
  @ApiOperation({
    summary: 'Create a mover account',
    description:
      'ADMIN only. Creates an active mover account with an initial password. Copy the mover ID from the response to assign the mover to an order. The password hash is never returned.',
  })
  @ApiBody({
    type: CreateMoverDto,
    schema: {
      example: {
        fullName: 'Khaled Al-Shami',
        email: 'mover@example.com',
        phone: '+963955112233',
        password: 'MoverPass1!',
      },
    },
  })
  createMover(@Body() dto: CreateMoverDto) {
    return this.usersService.createMover(dto);
  }

  @Get()
  @ApiOperation({
    summary: 'List mover accounts',
    description:
      'ADMIN only. Omit isActive to list all movers, or use true/false to filter by status. Use the ID of an active mover when assigning an order.',
  })
  @ApiQuery({
    name: 'isActive',
    required: false,
    enum: ['true', 'false'],
    description: 'Optionally filter movers by account status.',
  })
  listMovers(@Query('isActive') isActive?: string) {
    if (isActive === undefined) {
      return this.usersService.listMovers();
    }

    if (isActive !== 'true' && isActive !== 'false') {
      throw new BadRequestException('isActive must be true or false');
    }

    return this.usersService.listMovers(isActive === 'true');
  }

  @Patch(':id/status')
  @ApiOperation({
    summary: 'Activate or deactivate a mover account',
    description:
      'ADMIN only. Send isActive=true to activate or false to deactivate the account.',
  })
  @ApiParam({
    name: 'id',
    description: 'Mover account UUID returned by GET /admin/movers.',
    example: '9b03a836-8d75-4bbc-8ac7-8cb638e3c04b',
  })
  @ApiBody({
    type: SetMoverStatusDto,
    examples: {
      deactivate: { summary: 'Deactivate mover', value: { isActive: false } },
      activate: { summary: 'Activate mover', value: { isActive: true } },
    },
  })
  setMoverActiveStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetMoverStatusDto,
  ) {
    return this.usersService.setMoverActiveStatus(id, dto.isActive);
  }
}
