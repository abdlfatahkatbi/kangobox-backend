import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { CreateAdminDto } from './dto/create-admin.dto';
import { CreateMoverDto } from './dto/create-mover.dto';
import { UsersService } from './users.service';

jest.mock('bcrypt', () => ({
  hash: jest.fn(),
}));

describe('UsersService', () => {
  let service: UsersService;

  const prisma = {
    user: {
      create: jest.fn(),
      findMany: jest.fn(),
      groupBy: jest.fn(),
      updateMany: jest.fn(),
      findUniqueOrThrow: jest.fn(),
    },
  };

  const moverDto: CreateMoverDto = {
    fullName: 'Ahmad Al-Ali',
    email: 'ahmad@example.com',
    phone: '+963912345678',
    password: 'StrongPass1!',
  };
  const adminDto: CreateAdminDto = {
    fullName: 'Sara Admin',
    email: 'sara@example.com',
    phone: '+963912345679',
    password: 'StrongPass1!',
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [UsersService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get(UsersService);
  });

  it('creates a mover with a hashed password and safe selected fields', async () => {
    (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-password');
    const safeMover = {
      id: 'mover-1',
      fullName: moverDto.fullName,
      email: moverDto.email,
      phone: moverDto.phone,
      role: UserRole.MOVER,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    prisma.user.create.mockResolvedValue(safeMover);

    const result = await service.createMover(moverDto);

    expect(bcrypt.hash).toHaveBeenCalledWith(moverDto.password, 12);
    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: moverDto.email,
          passwordHash: 'hashed-password',
          role: UserRole.MOVER,
        }),
        select: expect.not.objectContaining({ passwordHash: true }),
      }),
    );
    expect(result).toEqual(safeMover);
    expect(result).not.toHaveProperty('passwordHash');
  });

  it('converts a duplicate email database error into a conflict response', async () => {
    (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-password');
    prisma.user.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );

    await expect(service.createMover(moverDto)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('creates an admin with a hashed password and safe selected fields', async () => {
    (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-password');
    const safeAdmin = {
      id: 'admin-2',
      fullName: adminDto.fullName,
      email: adminDto.email,
      phone: adminDto.phone,
      role: UserRole.ADMIN,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    prisma.user.create.mockResolvedValue(safeAdmin);

    const result = await service.createAdmin(adminDto);

    expect(bcrypt.hash).toHaveBeenCalledWith(adminDto.password, 12);
    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: adminDto.email,
          passwordHash: 'hashed-password',
          role: UserRole.ADMIN,
        }),
        select: expect.not.objectContaining({ passwordHash: true }),
      }),
    );
    expect(result).toEqual(safeAdmin);
    expect(result).not.toHaveProperty('passwordHash');
  });

  it('converts duplicate admin email errors into conflicts', async () => {
    (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-password');
    prisma.user.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );

    await expect(service.createAdmin(adminDto)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('lists only movers and applies the optional active-state filter', async () => {
    prisma.user.findMany.mockResolvedValue([]);

    await service.listMovers(true);

    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { role: UserRole.MOVER, isActive: true },
      }),
    );
  });

  it('lists both active and inactive movers when no status filter is provided', async () => {
    prisma.user.findMany.mockResolvedValue([]);

    await service.listMovers();

    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { role: UserRole.MOVER },
      }),
    );
  });

  it('lists only customers and applies the optional active-state filter', async () => {
    prisma.user.findMany.mockResolvedValue([]);

    await service.listCustomers(false);

    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { role: UserRole.CUSTOMER, isActive: false },
        orderBy: { fullName: 'asc' },
      }),
    );
  });

  it('lists admins and applies the optional active-state filter', async () => {
    prisma.user.findMany.mockResolvedValue([]);

    await service.listAdmins(false);

    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { role: UserRole.ADMIN, isActive: false },
      }),
    );
  });

  it('updates status only for an admin and returns safe fields', async () => {
    const safeAdmin = {
      id: 'admin-2',
      role: UserRole.ADMIN,
      isActive: false,
    };
    prisma.user.updateMany.mockResolvedValue({ count: 1 });
    prisma.user.findUniqueOrThrow.mockResolvedValue(safeAdmin);

    const result = await service.setAdminActiveStatus(
      'admin-2',
      false,
      'current-admin',
    );

    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: 'admin-2', role: UserRole.ADMIN },
      data: { isActive: false },
    });
    expect(result).toEqual(safeAdmin);
  });

  it('prevents an admin from deactivating their own account', async () => {
    await expect(
      service.setAdminActiveStatus('current-admin', false, 'current-admin'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });

  it('returns not found when the ID is not an admin', async () => {
    prisma.user.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.setAdminActiveStatus('not-an-admin', false, 'current-admin'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.user.findUniqueOrThrow).not.toHaveBeenCalled();
  });

  it('updates status only for a mover and returns safe fields', async () => {
    const safeMover = {
      id: 'mover-1',
      role: UserRole.MOVER,
      isActive: false,
    };
    prisma.user.updateMany.mockResolvedValue({ count: 1 });
    prisma.user.findUniqueOrThrow.mockResolvedValue(safeMover);

    const result = await service.setMoverActiveStatus('mover-1', false);

    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: 'mover-1', role: UserRole.MOVER },
      data: { isActive: false },
    });
    expect(result).toEqual(safeMover);
  });

  it('returns not found when the ID is not a mover', async () => {
    prisma.user.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.setMoverActiveStatus('not-a-mover', false),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.user.findUniqueOrThrow).not.toHaveBeenCalled();
  });
});
