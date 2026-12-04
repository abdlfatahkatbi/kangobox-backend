import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { AuthService, SessionMeta } from './auth.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { RegisterDto } from './dto/register.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';

interface AuthenticatedUser {
  id: string;
  email: string;
  role: string;
  sessionId: string;
}

/**
 * Exposes enterprise-grade authentication, multi-device sessions,
 * and OWASP-compliant password reset endpoints.
 */
@ApiTags('Auth & Sessions')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /** Registers a new CUSTOMER account and starts an initial device session. */
  @Post('register')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiOperation({
    summary: 'Register a customer account',
    description:
      'Creates a CUSTOMER account and starts its first session. Copy the accessToken from the response into Authorize to use protected customer endpoints.',
  })
  @ApiBody({
    type: RegisterDto,
    schema: {
      example: {
        fullName: 'Ahmad Al-Ali',
        email: 'ahmad@example.com',
        phone: '+963912345678',
        password: 'StrongPass1!',
      },
    },
  })
  register(@Body() dto: RegisterDto, @Req() req: Request) {
    return this.authService.register(dto, this.extractMeta(req));
  }

  /** Logs in ADMIN, MOVER, or CUSTOMER and creates a tracked device session. */
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({
    summary: 'Sign in and start a session',
    description:
      'Signs in an ADMIN, MOVER, or CUSTOMER account. The examples below match prisma/seed.ts and work only when the target database has been seeded and these accounts did not already exist with different passwords. Copy the accessToken from the response into Authorize. Use the refreshToken only with /auth/refresh. Seed accounts are for local development and must not be used in production.',
  })
  @ApiBody({
    type: LoginDto,
    examples: {
      admin: {
        summary: 'Seed admin account (local development only)',
        value: {
          email: 'admin@kangobox.com',
          password: 'Admin123!',
        },
      },
      mover: {
        summary: 'Seed mover account (local development only)',
        value: {
          email: 'mover@kangobox.com',
          password: 'Mover123!',
        },
      },
      customer: {
        summary: 'Seed customer account (local development only)',
        value: {
          email: 'customer@kangobox.com',
          password: 'Customer123!',
        },
      },
    },
  })
  login(@Body() dto: LoginDto, @Req() req: Request) {
    return this.authService.login(dto, this.extractMeta(req));
  }

  /** Rotates a valid refresh token (auto-revokes all sessions if token reuse is detected). */
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({
    summary: 'Refresh session tokens',
    description:
      'Revokes the submitted refreshToken and returns a new accessToken and refreshToken. Use the latest refreshToken only once.',
  })
  @ApiBody({
    type: RefreshTokenDto,
    schema: {
      example: {
        refreshToken: 'PASTE_REFRESH_TOKEN_FROM_LOGIN_RESPONSE',
      },
    },
  })
  refresh(@Body() dto: RefreshTokenDto, @Req() req: Request) {
    return this.authService.refreshTokens(
      dto.refreshToken,
      this.extractMeta(req),
    );
  }

  /** Requests a single-use password reset token (strictly rate-limited to 3 req/min). */
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 3, ttl: 60000 } })
  @ApiOperation({
    summary: 'Request a password reset email',
    description:
      'Sends a single-use reset link if the email belongs to an account. The response is intentionally generic so it does not reveal whether the account exists.',
  })
  @ApiBody({
    type: ForgotPasswordDto,
    schema: { example: { email: 'customer@example.com' } },
  })
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto);
  }

  /** Resets the password using a valid reset token and revokes all active sessions. */
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 3, ttl: 60000 } })
  @ApiOperation({
    summary: 'Set a new password with a reset token',
    description:
      'Submit the token from the reset link before it expires. All active sessions are revoked when the password is reset.',
  })
  @ApiBody({
    type: ResetPasswordDto,
    schema: {
      example: {
        token: 'PASTE_TOKEN_FROM_PASSWORD_RESET_EMAIL',
        newPassword: 'NewStrongPass1!',
      },
    },
  })
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto);
  }

  /** Logs out ONLY the current device and immediately invalidates its access token. */
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Sign out this device',
    description:
      'Revokes only the session associated with the accessToken used for this request.',
  })
  logout(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.logout(user.id, user.sessionId);
  }

  /** Logs out ALL devices by revoking every active session for this user. */
  @Post('logout-all')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Sign out all devices',
    description:
      'Revokes all active sessions for the account, including the current session.',
  })
  logoutAll(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.logoutAll(user.id);
  }

  /** Lists all active device sessions for the authenticated user. */
  @Get('sessions')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'List active device sessions',
    description:
      'Returns safe information about the account sessions. Secret token values are never returned.',
  })
  listSessions(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.listSessions(user.id, user.sessionId);
  }

  /** Revokes a specific device session by UUID (must belong to the caller). */
  @Delete('sessions/:sessionId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Revoke a device session',
    description:
      'Revokes the session identified by sessionId if it belongs to the authenticated account.',
  })
  @ApiParam({
    name: 'sessionId',
    description: 'Session UUID returned by GET /auth/sessions.',
    example: '9b03a836-8d75-4bbc-8ac7-8cb638e3c04b',
  })
  revokeSession(
    @CurrentUser() user: AuthenticatedUser,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
  ) {
    return this.authService.revokeSession(user.id, sessionId);
  }

  /** Changes password and revokes all active sessions across all devices. */
  @Patch('change-password')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiOperation({
    summary: 'Change password',
    description:
      'Requires the current password and a strong new password. All sessions are revoked after the password changes.',
  })
  @ApiBody({
    type: ChangePasswordDto,
    schema: {
      example: {
        currentPassword: 'CurrentPassword1!',
        newPassword: 'NewStrongPass1!',
      },
    },
  })
  changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.authService.changePassword(user.id, dto);
  }

  /** Returns the authenticated user's safe profile. */
  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get the current profile',
    description:
      'Returns the safe profile information for the authenticated account.',
  })
  getMe(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.getMe(user.id);
  }

  /** Extracts client device user-agent and IP address for session auditing. */
  private extractMeta(req: Request): SessionMeta {
    const userAgent = req.headers['user-agent']?.slice(0, 255);
    const ipAddress =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
      req.ip;
    return { userAgent, ipAddress };
  }
}
