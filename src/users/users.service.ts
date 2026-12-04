import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { CreateAdminDto } from './dto/create-admin.dto';
import { CreateMoverDto } from './dto/create-mover.dto';

const BCRYPT_ROUNDS = 12;

const safeUserSelect = {
  id: true,
  fullName: true,
  email: true,
  phone: true,
  role: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async createMover(dto: CreateMoverDto) {
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);

    try {
      return await this.prisma.user.create({
        data: {
          fullName: dto.fullName,
          email: dto.email,
          phone: dto.phone,
          passwordHash,
          role: UserRole.MOVER,
        },
        select: safeUserSelect,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Email is already registered');
      }

      throw error;
    }
  }

  async createAdmin(dto: CreateAdminDto) {
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);

    try {
      return await this.prisma.user.create({
        data: {
          fullName: dto.fullName,
          email: dto.email,
          phone: dto.phone,
          passwordHash,
          role: UserRole.ADMIN,
        },
        select: safeUserSelect,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Email is already registered');
      }

      throw error;
    }
  }

  listMovers(isActive?: boolean) {
    return this.prisma.user.findMany({
      where: {
        role: UserRole.MOVER,
        ...(isActive === undefined ? {} : { isActive }),
      },
      select: safeUserSelect,
      orderBy: { fullName: 'asc' },
    });
  }

  listCustomers(isActive?: boolean) {
    return this.prisma.user.findMany({
      where: {
        role: UserRole.CUSTOMER,
        ...(isActive === undefined ? {} : { isActive }),
      },
      select: safeUserSelect,
      orderBy: { fullName: 'asc' },
    });
  }

  listAdmins(isActive?: boolean) {
    return this.prisma.user.findMany({
      where: {
        role: UserRole.ADMIN,
        ...(isActive === undefined ? {} : { isActive }),
      },
      select: safeUserSelect,
      orderBy: { fullName: 'asc' },
    });
  }

  async setMoverActiveStatus(id: string, isActive: boolean) {
    const result = await this.prisma.user.updateMany({
      where: { id, role: UserRole.MOVER },
      data: { isActive },
    });

    if (result.count === 0) {
      throw new NotFoundException('Mover not found');
    }

    return this.prisma.user.findUniqueOrThrow({
      where: { id },
      select: safeUserSelect,
    });
  }

  async setAdminActiveStatus(
    id: string,
    isActive: boolean,
    currentAdminId: string,
  ) {
    if (!isActive && id === currentAdminId) {
      throw new ConflictException(
        'You cannot deactivate your own admin account',
      );
    }

    const result = await this.prisma.user.updateMany({
      where: { id, role: UserRole.ADMIN },
      data: { isActive },
    });

    if (result.count === 0) {
      throw new NotFoundException('Admin not found');
    }

    return this.prisma.user.findUniqueOrThrow({
      where: { id },
      select: safeUserSelect,
    });
  }
}
