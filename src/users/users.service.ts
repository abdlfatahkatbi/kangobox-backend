import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { CreateMoverDto } from './dto/create-mover.dto';

const BCRYPT_ROUNDS = 12;

const moverSelect = {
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
        select: moverSelect,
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
      select: moverSelect,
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
      select: moverSelect,
    });
  }
}
