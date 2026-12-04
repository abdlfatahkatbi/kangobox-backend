import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import type { AuthenticatedUser } from './boxes.types';
import { QueryBoxesDto } from './dto/query-boxes.dto';
import { UpdateBoxDto } from './dto/update-box.dto';
import { BoxesService } from './boxes.service';

@ApiTags('Boxes')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('boxes')
export class BoxesController {
  constructor(private readonly boxesService: BoxesService) {}

  @Get()
  @Roles(UserRole.ADMIN, UserRole.MOVER, UserRole.CUSTOMER)
  @ApiOperation({
    summary: 'List boxes visible to the authenticated user',
    description:
      'ADMIN sees all boxes; MOVER and CUSTOMER results are restricted to their assigned or owned orders.',
  })
  @ApiOkResponse({ description: 'Paginated boxes visible to this user.' })
  @ApiResponse({ status: 401, description: 'Authentication is required.' })
  findAll(
    @Query() query: QueryBoxesDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.boxesService.findAll(user, query);
  }

  @Get('qr/:qrPayload')
  @Roles(UserRole.ADMIN, UserRole.MOVER, UserRole.CUSTOMER)
  @ApiOperation({
    summary: 'Read safe box details through its QR payload',
    description:
      'Requires authentication and verifies the user owns or is assigned to the box order. A QR payload alone does not grant access.',
  })
  @ApiForbiddenResponse({ description: 'The box is outside your orders.' })
  @ApiNotFoundResponse({ description: 'Box not found.' })
  @ApiOkResponse({
    description: 'Safe box fields only; no customer or order details.',
    schema: {
      example: {
        boxCode: 'KGB-123-BOX-1',
        boxName: 'Kitchen Box',
        room: 'Kitchen',
        isFragile: true,
        contents: ['Plates', 'Glasses'],
        status: 'PENDING',
      },
    },
  })
  findByQrPayload(
    @Param('qrPayload') qrPayload: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.boxesService.findByQrPayload(qrPayload, user);
  }

  @Get(':id/qr')
  @Roles(UserRole.ADMIN, UserRole.MOVER, UserRole.CUSTOMER)
  @ApiOperation({
    summary: 'Generate or retrieve a private QR image for an existing box',
    description:
      'Encodes the existing random qrPayload and returns a five-minute signed image URL.',
  })
  @ApiOkResponse({
    description: 'A private QR image URL signed for five minutes.',
    schema: {
      example: {
        boxId: 'c0a80123-4567-489a-8abc-123456789012',
        boxCode: 'KGB-123-BOX-1',
        imageUrl: 'https://res.cloudinary.com/...signed...',
        expiresAt: '2026-12-02T10:05:00.000Z',
      },
    },
  })
  @ApiNotFoundResponse({ description: 'Box not found.' })
  getQrCode(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.boxesService.getQrCode(id, user);
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN, UserRole.MOVER, UserRole.CUSTOMER)
  @ApiOperation({
    summary: 'Update editable box information',
    description:
      'Customers can update boxes on their own orders; movers can update assigned orders. Protected identifiers and status cannot be edited.',
  })
  @ApiForbiddenResponse({
    description: 'The box is not assigned to this mover.',
  })
  @ApiOkResponse({ description: 'Updated box information.' })
  @ApiResponse({ status: 400, description: 'Invalid update fields.' })
  @ApiNotFoundResponse({ description: 'Box not found.' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBoxDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.boxesService.update(id, dto, user);
  }

  @Get(':id')
  @Roles(UserRole.ADMIN, UserRole.MOVER, UserRole.CUSTOMER)
  @ApiOperation({
    summary: 'Get box details visible to the authenticated user',
  })
  @ApiOkResponse({
    description: 'Box information excluding private QR payloads.',
  })
  @ApiResponse({ status: 403, description: 'The box is outside your orders.' })
  @ApiNotFoundResponse({ description: 'Box not found.' })
  findById(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.boxesService.findById(id, user);
  }
}
