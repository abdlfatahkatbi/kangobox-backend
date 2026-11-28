import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { AuthService } from './auth.service';
import { CreateWorkerDto } from './dto/create-worker.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

@ApiTags('Auth & Workers')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /** Public customer registration (rate-limited to 5 requests per minute). */
  @Post('register')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiOperation({ summary: 'Register a new customer account' })
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  /** Public login for CUSTOMER, WORKER, and ADMIN (rate-limited to 10 req/min). */
  @Post('login')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({ summary: 'Login for CUSTOMER, WORKER, or ADMIN' })
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  /** Returns the currently authenticated user profile. */
  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get authenticated user profile' })
  getMe(@CurrentUser() user: { id: string }) {
    return this.authService.getMe(user.id);
  }

  /** ADMIN-only: creates a WORKER account for the dedicated Worker Dashboard. */
  @Post('workers')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a WORKER account (ADMIN only)' })
  createWorker(@Body() dto: CreateWorkerDto) {
    return this.authService.createWorker(dto);
  }

  /** ADMIN-only: lists all WORKER accounts. */
  @Get('workers')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List all WORKER accounts (ADMIN only)' })
  listWorkers() {
    return this.authService.listWorkers();
  }
}
