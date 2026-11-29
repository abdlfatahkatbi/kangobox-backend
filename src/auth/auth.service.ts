import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { JwtPayload } from './strategies/jwt.strategy';

const BCRYPT_ROUNDS = 12;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export interface SessionMeta {
  userAgent?: string;
  ipAddress?: string;
}

/**
 * Enterprise-grade AuthService supporting multi-device sessions,
 * instant access-token revocation, refresh-token rotation, and reuse detection.
 */
@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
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
   * If a revoked or already-rotated token is presented (reuse detection),
   * revokes ALL sessions for that user to contain potential token theft.
   */
  async refreshTokens(refreshToken: string, meta: SessionMeta) {
    const refreshSecret =
      this.configService.get<string>('JWT_REFRESH_SECRET') ||
      'kangobox-refresh-secret';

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

    // Reuse detection: revoked session or mismatched hash => possible theft
    const isRevokedOrExpired =
      session.revokedAt !== null || session.expiresAt < new Date();
    const tokenMatches = await bcrypt.compare(
      this.preHashToken(refreshToken),
      session.refreshTokenHash,
    );

    if (isRevokedOrExpired || !tokenMatches) {
      await this.revokeAllUserSessions(session.userId);
      throw new UnauthorizedException(
        'Security alert: refresh token reuse detected. All sessions have been revoked.',
      );
    }

    // Rotate tokens in place on the same session record
    const tokens = await this.signTokenPair(
      session.user.id,
      session.id,
      session.user.email,
      session.user.role,
    );

    const newHash = await bcrypt.hash(
      this.preHashToken(tokens.refreshToken),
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

  /** Changes password and revokes ALL active sessions across all devices. */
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

  /** Pre-hashes JWT with SHA-256 to avoid bcrypt's 72-byte truncation limit. */
  private preHashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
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
      this.preHashToken(tokens.refreshToken),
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

    const accessSecret =
      this.configService.get<string>('JWT_SECRET') || 'kangobox-secret';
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
