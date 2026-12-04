import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import { CreateServiceDto } from './dto/create-service.dto.js';
import { QueryServicesDto } from './dto/query-services.dto.js';
import { UpdateServiceDto } from './dto/update-service.dto.js';
import { ServicesService } from './services.service.js';

@ApiTags('Services')
@Controller('services')
export class ServicesController {
  constructor(private readonly servicesService: ServicesService) {}

  @Get()
  @ApiOperation({
    summary: 'List active services',
    description:
      'Public endpoint that returns active services only. Copy a service ID from the response when requesting an estimate or creating a booking.',
  })
  findPublic() {
    return this.servicesService.findPublic();
  }
}

@ApiTags('Admin services')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('admin/services')
export class AdminServicesController {
  constructor(private readonly servicesService: ServicesService) {}

  @Get()
  @ApiOperation({
    summary: 'List services for administration',
    description:
      'ADMIN only. Supports search, active-status filtering, and pagination. Inactive services appear here but cannot be used in new booking estimates.',
  })
  findAll(@Query() query: QueryServicesDto) {
    return this.servicesService.findAll(query);
  }

  @Post()
  @ApiOperation({
    summary: 'Add a service to the catalog',
    description:
      'ADMIN only. Creates an active service. The price must be positive; changing it later does not affect prices stored on existing orders.',
  })
  @ApiBody({
    type: CreateServiceDto,
    schema: {
      example: {
        name: 'Fragile Items Packing',
        description: 'Protective wrapping for glassware and electronics',
        thumbnailUrl: 'https://example.com/fragile-packing.jpg',
        price: '15.00',
        pricingUnit: 'FIXED',
      },
    },
  })
  create(@Body() dto: CreateServiceDto) {
    return this.servicesService.create(dto);
  }

  @Put(':id')
  @ApiOperation({
    summary: 'Update service details',
    description:
      'ADMIN only. Updates only the fields provided; send one or more fields. The new price applies to future estimates and bookings and does not change the service price snapshot on existing orders.',
  })
  @ApiParam({
    name: 'id',
    description:
      'Service UUID returned by GET /admin/services or GET /services.',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiBody({
    type: UpdateServiceDto,
    schema: {
      example: {
        name: 'Fragile Items Packing',
        description: 'Protective wrapping for fragile belongings',
        price: '18.00',
        pricingUnit: 'FIXED',
      },
    },
  })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateServiceDto,
  ) {
    return this.servicesService.update(id, dto);
  }

  @Patch(':id/toggle')
  @ApiOperation({
    summary: 'Toggle service availability',
    description:
      'ADMIN only. Toggles the service between active and inactive. Inactive services are hidden from public listings and rejected in new estimates.',
  })
  @ApiParam({
    name: 'id',
    description:
      'Service UUID returned by GET /admin/services or GET /services.',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  toggle(@Param('id', ParseUUIDPipe) id: string) {
    return this.servicesService.toggle(id);
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Delete an unused service',
    description:
      'ADMIN only. A service can be deleted if it is not associated with an existing order. If it has been used in a booking, deactivate it instead.',
  })
  @ApiParam({
    name: 'id',
    description:
      'Service UUID returned by GET /admin/services or GET /services.',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.servicesService.remove(id);
  }
}
