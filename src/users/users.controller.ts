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
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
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
  @ApiOperation({ summary: 'Create a mover account' })
  createMover(@Body() dto: CreateMoverDto) {
    return this.usersService.createMover(dto);
  }

  @Get()
  @ApiOperation({ summary: 'List mover accounts, optionally filtered by status' })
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
  @ApiOperation({ summary: 'Activate or deactivate a mover account' })
  setMoverActiveStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetMoverStatusDto,
  ) {
    return this.usersService.setMoverActiveStatus(id, dto.isActive);
  }
}
