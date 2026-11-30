import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CreateServiceDto } from './dto/create-service.dto.js';
import { QueryServicesDto } from './dto/query-services.dto.js';
import { UpdateServiceDto } from './dto/update-service.dto.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class ServicesService {
  constructor(private readonly prisma: PrismaService) {}

  findPublic() {
    return this.prisma.service.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        description: true,
        thumbnailUrl: true,
        price: true,
        pricingUnit: true,
      },
      orderBy: { name: 'asc' },
    });
  }

  async findAll(query: QueryServicesDto) {
    const where: Prisma.ServiceWhereInput = {};

    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { description: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    if (query.isActive !== undefined) {
      where.isActive = query.isActive;
    }

    const { page, limit } = query;
    const [data, total] = await this.prisma.$transaction([
      this.prisma.service.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.service.count({ where }),
    ]);

    return {
      items: data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async create(dto: CreateServiceDto) {
    try {
      return await this.prisma.service.create({
        data: {
          name: dto.name,
          description: dto.description,
          thumbnailUrl: dto.thumbnailUrl,
          price: new Prisma.Decimal(dto.price),
          pricingUnit: dto.pricingUnit,
        },
      });
    } catch (error) {
      this.handlePrismaError(error);
    }
  }

  async update(id: string, dto: UpdateServiceDto) {
    const data: Prisma.ServiceUpdateInput = {};

    if (dto.name !== undefined) data.name = dto.name;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.thumbnailUrl !== undefined) data.thumbnailUrl = dto.thumbnailUrl;
    if (dto.price !== undefined) data.price = new Prisma.Decimal(dto.price);
    if (dto.pricingUnit !== undefined) data.pricingUnit = dto.pricingUnit;

    if (Object.keys(data).length === 0) {
      throw new BadRequestException(
        'At least one editable service field must be provided.',
      );
    }

    try {
      return await this.prisma.service.update({
        where: { id },
        data,
      });
    } catch (error) {
      this.handlePrismaError(error);
    }
  }

  async toggle(id: string) {
    try {
      return await this.prisma.$transaction(async (transaction) => {
        const service = await transaction.service.findUnique({
          where: { id },
          select: { id: true, isActive: true },
        });

        if (!service) {
          throw new NotFoundException('Service not found.');
        }

        return transaction.service.update({
          where: { id },
          data: { isActive: !service.isActive },
        });
      });
    } catch (error) {
      this.handlePrismaError(error);
    }
  }

  async remove(id: string) {
    try {
      return await this.prisma.$transaction(async (transaction) => {
        const service = await transaction.service.findUnique({
          where: { id },
          select: { id: true },
        });

        if (!service) {
          throw new NotFoundException('Service not found.');
        }

        const orderServiceCount = await transaction.orderService.count({
          where: { serviceId: id },
        });

        if (orderServiceCount > 0) {
          throw new ConflictException(
            'This service is linked to existing orders. Deactivate it instead of deleting it.',
          );
        }

        return transaction.service.delete({ where: { id } });
      });
    } catch (error) {
      this.handlePrismaError(error);
    }
  }

  private handlePrismaError(error: unknown): never {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') {
        throw new ConflictException(
          'A service with this name already exists.',
        );
      }

      if (error.code === 'P2025') {
        throw new NotFoundException('Service not found.');
      }

      if (error.code === 'P2003') {
        throw new ConflictException(
          'This service is linked to existing orders. Deactivate it instead of deleting it.',
        );
      }
    }

    throw error;
  }
}
