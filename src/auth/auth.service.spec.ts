import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import { PrismaService } from '../prisma/prisma.service';
import { PasswordResetEmailService } from '../email/password-reset-email.service';

jest.mock('bcrypt', () => ({
  hash: jest.fn(),
  compare: jest.fn(),
}));

describe('AuthService', () => {
  let service: AuthService;

  const prisma = {
    $transaction: jest.fn(),
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    userSession: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    passwordResetToken: {
      updateMany: jest.fn(),
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
  };

  const jwt = {
    verifyAsync: jest.fn(),
    signAsync: jest
      .fn()
      .mockResolvedValueOnce('access-token')
      .mockResolvedValueOnce('refresh-token'),
  };

  const passwordResetEmail = {
    sendPasswordResetEmail: jest.fn(),
  };

  const config = {
    get: jest.fn((key: string) => {
      const values: Record<string, string> = {
        JWT_SECRET: 'test-access-secret',
        JWT_REFRESH_SECRET: 'test-refresh-secret',
        JWT_EXPIRES_IN: '15m',
        JWT_REFRESH_EXPIRES_IN: '7d',
        FRONTEND_URL: 'http://localhost:5173',
      };
      return values[key];
    }),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    prisma.$transaction.mockImplementation(async (operations: unknown) => {
      if (Array.isArray(operations)) return operations;
      return operations;
    });
    prisma.userSession.updateMany.mockResolvedValue({ count: 1 });
    prisma.passwordResetToken.updateMany.mockResolvedValue({ count: 1 });
    passwordResetEmail.sendPasswordResetEmail.mockResolvedValue(undefined);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: JwtService, useValue: jwt },
        { provide: ConfigService, useValue: config },
        { provide: PasswordResetEmailService, useValue: passwordResetEmail },
      ],
    }).compile();

    service = module.get(AuthService);
  });

  const meta = {
    userAgent: 'jest-agent',
    ipAddress: '127.0.0.1',
  };

  it('registers a CUSTOMER and creates a session', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockResolvedValue({
      id: 'user-1',
      fullName: 'Ahmad',
      email: 'ahmad@example.com',
      phone: '+963912345678',
      role: UserRole.CUSTOMER,
    });
    (bcrypt.hash as jest.Mock).mockResolvedValue('password-hash');
    jwt.signAsync
      .mockResolvedValueOnce('access-token')
      .mockResolvedValueOnce('refresh-token');
    prisma.userSession.create.mockResolvedValue({ id: 'session-1' });

    const result = await service.register(
      {
        fullName: 'Ahmad',
        email: 'ahmad@example.com',
        phone: '+963912345678',
        password: 'StrongPass1',
      },
      meta,
    );

    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          role: UserRole.CUSTOMER,
          passwordHash: 'password-hash',
        }),
      }),
    );
    expect(prisma.userSession.create).toHaveBeenCalled();
    expect(result.user.email).toBe('ahmad@example.com');
  });

  it('rejects duplicate registration', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'existing-user' });

    await expect(
      service.register(
        {
          fullName: 'Ahmad',
          email: 'ahmad@example.com',
          phone: '+963912345678',
          password: 'StrongPass1',
        },
        meta,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('logs in a valid active user', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      fullName: 'Ahmad',
      email: 'ahmad@example.com',
      phone: '+963912345678',
      role: UserRole.CUSTOMER,
      isActive: true,
      passwordHash: 'password-hash',
    });
    (bcrypt.compare as jest.Mock).mockResolvedValue(true);
    (bcrypt.hash as jest.Mock).mockResolvedValue('refresh-hash');
    jwt.signAsync
      .mockResolvedValueOnce('access-token')
      .mockResolvedValueOnce('refresh-token');
    prisma.userSession.create.mockResolvedValue({ id: 'session-1' });

    const result = await service.login(
      { email: 'ahmad@example.com', password: 'StrongPass1' },
      meta,
    );

    expect(result.accessToken).toBe('access-token');
    expect(result.refreshToken).toBe('refresh-token');
    expect(result.user.role).toBe(UserRole.CUSTOMER);
  });

  it('returns the same generic failure for unknown users', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(
      service.login(
        { email: 'missing@example.com', password: 'WrongPass1' },
        meta,
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects login for inactive users', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'inactive@example.com',
      isActive: false,
      passwordHash: 'password-hash',
      role: UserRole.CUSTOMER,
    });

    await expect(
      service.login(
        { email: 'inactive@example.com', password: 'StrongPass1' },
        meta,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects a wrong password', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'ahmad@example.com',
      isActive: true,
      passwordHash: 'password-hash',
      role: UserRole.CUSTOMER,
    });
    (bcrypt.compare as jest.Mock).mockResolvedValue(false);

    await expect(
      service.login(
        { email: 'ahmad@example.com', password: 'WrongPass1' },
        meta,
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('changes password and revokes every active session', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      passwordHash: 'old-hash',
    });
    (bcrypt.compare as jest.Mock).mockResolvedValue(true);
    (bcrypt.hash as jest.Mock).mockResolvedValue('new-hash');

    const result = await service.changePassword('user-1', {
      currentPassword: 'OldPass123',
      newPassword: 'NewPass123',
    });

    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { passwordHash: 'new-hash' } }),
    );
    expect(prisma.userSession.updateMany).toHaveBeenCalled();
    expect(result).toEqual({ passwordChanged: true, allSessionsRevoked: true });
  });

  it('rejects password change with the same password', async () => {
    await expect(
      service.changePassword('user-1', {
        currentPassword: 'SamePass123',
        newPassword: 'SamePass123',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('returns a generic forgot-password response for unknown users', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    const result = await service.forgotPassword({
      email: 'missing@example.com',
    });

    expect(result.message).toContain('If an active account exists');
    expect(prisma.passwordResetToken.create).not.toHaveBeenCalled();
  });

  it('creates a 15-minute reset token for an active user', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'customer@example.com',
      isActive: true,
    });

    const result = await service.forgotPassword({
      email: 'customer@example.com',
    });

    expect(prisma.passwordResetToken.updateMany).toHaveBeenCalled();
    expect(prisma.passwordResetToken.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'user-1',
          expiresAt: expect.any(Date),
          tokenHash: expect.any(String),
        }),
      }),
    );
    expect(passwordResetEmail.sendPasswordResetEmail).toHaveBeenCalledWith(
      'customer@example.com',
      expect.stringMatching(
        /^http:\/\/localhost:5173\/reset-password\?token=[a-f0-9]{64}$/,
      ),
    );
    expect(result.message).toContain('password reset link');
  });

  it('keeps the generic response and invalidates the token when email delivery fails', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'customer@example.com',
      isActive: true,
    });
    passwordResetEmail.sendPasswordResetEmail.mockRejectedValue(
      new Error('SMTP unavailable'),
    );

    const result = await service.forgotPassword({
      email: 'customer@example.com',
    });

    expect(result.message).toContain('If an active account exists');
    expect(prisma.passwordResetToken.updateMany).toHaveBeenCalledTimes(2);
    expect(prisma.passwordResetToken.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { tokenHash: expect.any(String), usedAt: null },
        data: { usedAt: expect.any(Date) },
      }),
    );
  });

  it('rejects an invalid password-reset token', async () => {
    prisma.passwordResetToken.findUnique.mockResolvedValue(null);

    await expect(
      service.resetPassword({
        token: 'invalid-token',
        newPassword: 'NewPass123',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('resets password and revokes all sessions atomically', async () => {
    prisma.passwordResetToken.findUnique.mockResolvedValue({
      id: 'reset-1',
      userId: 'user-1',
      usedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: { id: 'user-1', isActive: true },
    });
    (bcrypt.hash as jest.Mock).mockResolvedValue('new-password-hash');

    const result = await service.resetPassword({
      token: 'valid-token',
      newPassword: 'NewPass123',
    });

    expect(prisma.$transaction).toHaveBeenCalled();
    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { passwordHash: 'new-password-hash' } }),
    );
    expect(prisma.passwordResetToken.update).toHaveBeenCalled();
    expect(prisma.userSession.updateMany).toHaveBeenCalled();
    expect(result).toEqual({ passwordReset: true, allSessionsRevoked: true });
  });

  it('revokes a specific active session owned by the caller', async () => {
    prisma.userSession.findFirst.mockResolvedValue({ id: 'session-2', userId: 'user-1' });

    const result = await service.revokeSession('user-1', 'session-2');

    expect(prisma.userSession.update).toHaveBeenCalledWith({
      where: { id: 'session-2' },
      data: { revokedAt: expect.any(Date) },
    });
    expect(result).toEqual({ revoked: true, sessionId: 'session-2' });
  });

  it('returns not found when revoking another or inactive session', async () => {
    prisma.userSession.findFirst.mockResolvedValue(null);

    await expect(
      service.revokeSession('user-1', 'session-2'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('logs out the current device only', async () => {
    const result = await service.logout('user-1', 'session-1');

    expect(prisma.userSession.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'session-1', userId: 'user-1', revokedAt: null },
      }),
    );
    expect(result).toEqual({ loggedOut: true, scope: 'current_device' });
  });

  it('lists sessions and marks the current one', async () => {
    prisma.userSession.findMany.mockResolvedValue([
      {
        id: 'session-1',
        userAgent: 'jest-agent',
        ipAddress: '127.0.0.1',
        createdAt: new Date(),
        updatedAt: new Date(),
        expiresAt: new Date(Date.now() + 60_000),
      },
    ]);

    const result = await service.listSessions('user-1', 'session-1');

    expect(result[0].isCurrent).toBe(true);
  });

  it('returns a safe profile and does not read passwordHash', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      fullName: 'Ahmad',
      email: 'ahmad@example.com',
      phone: '+963912345678',
      role: UserRole.CUSTOMER,
      isActive: true,
      createdAt: new Date(),
    });

    const result = await service.getMe('user-1');

    expect(prisma.user.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.not.objectContaining({ passwordHash: expect.anything() }),
      }),
    );
    expect(result).not.toHaveProperty('passwordHash');
  });
});
