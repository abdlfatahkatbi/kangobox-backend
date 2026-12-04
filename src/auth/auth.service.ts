import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { PasswordResetEmailService } from '../email/password-reset-email.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { LoginDto } from './dto/login.dto';
import { getRequiredSecret } from './get-required-secret';
import { RegisterDto } from './dto/register.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { JwtPayload } from './strategies/jwt.strategy';

const BCRYPT_ROUNDS = 12;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

export interface SessionMeta {
  userAgent?: string;
  ipAddress?: string;
}

/**
 * Enterprise-grade AuthService supporting multi-device sessions,
 * instant access-token revocation, refresh-token rotation with reuse detection,
 * and OWASP-compliant single-use password resets.
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly passwordResetEmailService: PasswordResetEmailService,
  ) {}

  /** Registers a new CUSTOMER account and creates an initial device session. */
  async register(dto: RegisterDto, meta: SessionMeta) {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    if (existing) {
      throw new ConflictException('Email is already registered');
    }

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    const user = await this.prisma.user.create({
      data: {
        fullName: dto.fullName,
        email: dto.email,
        phone: dto.phone,
        passwordHash,
        role: UserRole.CUSTOMER,
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        role: true,
      },
    });

    const tokens = await this.createSessionAndTokens(
      user.id,
      user.email,
      user.role,
      meta,
    );
    return { ...tokens, user };
  }

  /** Authenticates any role, checks isActive, and opens a new device session. */
  async login(dto: LoginDto, meta: SessionMeta) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (!user.isActive) {
      throw new ForbiddenException('This account has been deactivated');
    }

    const isPasswordValid = await bcrypt.compare(
      dto.password,
      user.passwordHash,
    );
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const tokens = await this.createSessionAndTokens(
      user.id,
      user.email,
      user.role,
      meta,
    );
    return {
      ...tokens,
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        role: user.role,
      },
    };
  }

  /**
   * Rotates a refresh token for its specific session.
   * Revokes ALL user sessions immediately if token reuse is detected.
   */
  async refreshTokens(refreshToken: string, meta: SessionMeta) {
    const refreshSecret = getRequiredSecret(
      this.configService,
      'JWT_REFRESH_SECRET',
    );
    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(refreshToken, {
        secret: refreshSecret,
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const session = await this.prisma.userSession.findUnique({
      where: { id: payload.sid },
      include: {
        user: { select: { id: true, email: true, role: true, isActive: true } },
      },
    });

    if (!session || session.userId !== payload.sub || !session.user.isActive) {
      throw new UnauthorizedException('Session not found or account inactive');
    }

    const isRevokedOrExpired =
      session.revokedAt !== null || session.expiresAt < new Date();
    const tokenMatches = await bcrypt.compare(
      this.sha256(refreshToken),
      session.refreshTokenHash,
    );

    if (isRevokedOrExpired || !tokenMatches) {
      await this.revokeAllUserSessions(session.userId);
      throw new UnauthorizedException(
        'Security alert: refresh token reuse detected. All sessions have been revoked.',
      );
    }

    const tokens = await this.signTokenPair(
      session.user.id,
      session.id,
      session.user.email,
      session.user.role,
    );

    const newHash = await bcrypt.hash(
      this.sha256(tokens.refreshToken),
      BCRYPT_ROUNDS,
    );

    await this.prisma.userSession.update({
      where: { id: session.id },
      data: {
        refreshTokenHash: newHash,
        userAgent: meta.userAgent ?? session.userAgent,
        ipAddress: meta.ipAddress ?? session.ipAddress,
        expiresAt: new Date(Date.now() + SEVEN_DAYS_MS),
      },
    });

    return tokens;
  }

  /** Logs out ONLY the current device session. */
  async logout(userId: string, sessionId: string) {
    await this.prisma.userSession.updateMany({
      where: { id: sessionId, userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { loggedOut: true, scope: 'current_device' };
  }

  /** Logs out ALL devices by revoking every active session for this user. */
  async logoutAll(userId: string) {
    const result = await this.revokeAllUserSessions(userId);
    return {
      loggedOut: true,
      scope: 'all_devices',
      revokedCount: result.count,
    };
  }

  /** Lists all active (non-revoked, non-expired) device sessions for the user. */
  async listSessions(userId: string, currentSessionId: string) {
    const sessions = await this.prisma.userSession.findMany({
      where: {
        userId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      select: {
        id: true,
        userAgent: true,
        ipAddress: true,
        createdAt: true,
        updatedAt: true,
        expiresAt: true,
      },
      orderBy: { updatedAt: 'desc' },
    });

    return sessions.map((s) => ({
      ...s,
      isCurrent: s.id === currentSessionId,
    }));
  }

  /** Revokes one specific device session owned by the authenticated user. */
  async revokeSession(userId: string, targetSessionId: string) {
    const session = await this.prisma.userSession.findFirst({
      where: { id: targetSessionId, userId, revokedAt: null },
    });
    if (!session) {
      throw new NotFoundException('Active session not found');
    }

    await this.prisma.userSession.update({
      where: { id: targetSessionId },
      data: { revokedAt: new Date() },
    });

    return { revoked: true, sessionId: targetSessionId };
  }

  /** Changes password for authenticated user and revokes all active sessions. */
  async changePassword(userId: string, dto: ChangePasswordDto) {
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException(
        'New password must be different from current password',
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, passwordHash: true },
    });
    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    const isCurrentValid = await bcrypt.compare(
      dto.currentPassword,
      user.passwordHash,
    );
    if (!isCurrentValid) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    const newPasswordHash = await bcrypt.hash(dto.newPassword, BCRYPT_ROUNDS);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { passwordHash: newPasswordHash },
      }),
      this.prisma.userSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    return { passwordChanged: true, allSessionsRevoked: true };
  }

  /**
   * Generates a 256-bit single-use password reset token (15m TTL).
   * Always returns a generic message to prevent email enumeration attacks.
   */
  async forgotPassword(dto: ForgotPasswordDto) {
    const safeResponse = {
      message:
        'If an active account exists with that email, a password reset link has been sent.',
    };

    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: { id: true, email: true, isActive: true },
    });

    if (!user || !user.isActive) {
      return safeResponse;
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = this.sha256(rawToken);
    const expiresAt = new Date(Date.now() + FIFTEEN_MINUTES_MS);

    // Invalidate older unused reset tokens for this user before storing the new one
    await this.prisma.$transaction([
      this.prisma.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      }),
      this.prisma.passwordResetToken.create({
        data: { userId: user.id, tokenHash, expiresAt },
      }),
    ]);

    const frontendUrl = (
      this.configService.get<string>('FRONTEND_URL') || 'http://localhost:5173'
    ).replace(/\/+$/, '');
    const resetLink = `${frontendUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
    try {
      await this.passwordResetEmailService.sendPasswordResetEmail(
        user.email,
        resetLink,
      );
    } catch {
      await this.prisma.passwordResetToken.updateMany({
        where: { tokenHash, usedAt: null },
        data: { usedAt: new Date() },
      });
      this.logger.error(
        'Password reset email delivery failed; generated token invalidated.',
      );
    }
    return safeResponse;
  }

  /**
   * Validates a single-use reset token, updates the password, marks the token used,
   * and revokes ALL active device sessions inside one atomic transaction.
   */
  async resetPassword(dto: ResetPasswordDto) {
    const tokenHash = this.sha256(dto.token);

    const resetRecord = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: { select: { id: true, isActive: true } } },
    });

    if (
      !resetRecord ||
      resetRecord.usedAt !== null ||
      resetRecord.expiresAt < new Date() ||
      !resetRecord.user.isActive
    ) {
      throw new BadRequestException('Invalid or expired password reset token');
    }

    const newPasswordHash = await bcrypt.hash(dto.newPassword, BCRYPT_ROUNDS);
    const now = new Date();

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: resetRecord.userId },
        data: { passwordHash: newPasswordHash },
      }),
      this.prisma.passwordResetToken.update({
        where: { id: resetRecord.id },
        data: { usedAt: now },
      }),
      this.prisma.userSession.updateMany({
        where: { userId: resetRecord.userId, revokedAt: null },
        data: { revokedAt: now },
      }),
    ]);

    return { passwordReset: true, allSessionsRevoked: true };
  }

  /** Returns the authenticated user's safe profile. */
  async getMe(userId: string) {
    return this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
    });
  }

  /** Computes a hex SHA-256 digest for safe token hashing and lookup. */
  private sha256(value: string): string {
    return crypto.createHash('sha256').update(value).digest('hex');
  }

  /** Marks all active sessions for a user as revoked. */
  private revokeAllUserSessions(userId: string) {
    return this.prisma.userSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** Generates a session UUID, signs access + refresh tokens, and stores the session. */
  private async createSessionAndTokens(
    userId: string,
    email: string,
    role: UserRole,
    meta: SessionMeta,
  ) {
    const sessionId = crypto.randomUUID();
    const tokens = await this.signTokenPair(userId, sessionId, email, role);
    const refreshTokenHash = await bcrypt.hash(
      this.sha256(tokens.refreshToken),
      BCRYPT_ROUNDS,
    );

    await this.prisma.userSession.create({
      data: {
        id: sessionId,
        userId,
        refreshTokenHash,
        userAgent: meta.userAgent,
        ipAddress: meta.ipAddress,
        expiresAt: new Date(Date.now() + SEVEN_DAYS_MS),
      },
    });

    return tokens;
  }

  /** Signs both short-lived accessToken and long-lived refreshToken with separate secrets. */
  private async signTokenPair(
    userId: string,
    sessionId: string,
    email: string,
    role: UserRole,
  ) {
    const payload: JwtPayload = { sub: userId, sid: sessionId, email, role };

    const accessSecret = getRequiredSecret(this.configService, 'JWT_SECRET');
    const accessExpiresIn =
      this.configService.get<string>('JWT_EXPIRES_IN') || '15m';

    const refreshSecret =
      this.configService.get<string>('JWT_REFRESH_SECRET') ||
      'kangobox-refresh-secret';
    const refreshExpiresIn =
      this.configService.get<string>('JWT_REFRESH_EXPIRES_IN') || '7d';

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload, {
        secret: accessSecret,
        expiresIn: accessExpiresIn as any,
      }),
      this.jwtService.signAsync(payload, {
        secret: refreshSecret,
        expiresIn: refreshExpiresIn as any,
      }),
    ]);

    return { accessToken, refreshToken };
  }
}
