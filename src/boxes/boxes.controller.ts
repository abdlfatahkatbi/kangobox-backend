import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import {
  ApiBearerAuth,
  ApiBody,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import type { AuthenticatedUser } from './boxes.types';
import { CreateBoxDto } from './dto/create-box.dto';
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
    summary: 'List boxes available to the account',
    description:
      'Authentication is required. ADMIN can see all boxes; MOVER can see boxes for assigned orders; CUSTOMER can see boxes for their own orders. Use page and limit to paginate results.',
  })
  @ApiOkResponse({ description: 'Paginated boxes visible to this user.' })
  @ApiResponse({ status: 401, description: 'Authentication is required.' })
  findAll(
    @Query() query: QueryBoxesDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.boxesService.findAll(user, query);
  }

  @Get('stats')
  @Roles(UserRole.ADMIN, UserRole.MOVER, UserRole.CUSTOMER)
  @ApiOperation({
    summary: 'Count boxes by status for the account',
    description:
      'ADMIN counts every box, MOVER counts boxes on assigned orders, and CUSTOMER counts boxes on their own orders. Use this to render the status summary cards. Must be declared before GET /boxes/:id.',
  })
  @ApiOkResponse({ description: 'Box counts grouped by status.' })
  getStats(@CurrentUser() user: AuthenticatedUser) {
    return this.boxesService.getStats(user);
  }

  @Post()
  @Roles(UserRole.ADMIN, UserRole.MOVER, UserRole.CUSTOMER)
  @ApiOperation({
    summary: 'Add one box to an accessible order',
    description:
      'ADMIN can add to any order, MOVER only to an assigned order, and CUSTOMER only to their own order. The server generates boxCode as <orderNumber>-BOX-<n> and a fresh QR payload. order.boxesCount and the price snapshot are intentionally left unchanged, so a manual box never alters the quoted total.',
  })
  @ApiBody({
    type: CreateBoxDto,
    schema: {
      example: {
        orderId: 'c0a80123-4567-489a-8abc-123456789012',
        boxName: 'Kitchen Box',
        room: 'Kitchen',
        isFragile: true,
        contents: ['Plates', 'Glasses'],
      },
    },
  })
  @ApiOkResponse({ description: 'The newly created box.' })
  @ApiResponse({ status: 401, description: 'Authentication is required.' })
  @ApiForbiddenResponse({ description: 'The order is outside your access.' })
  @ApiNotFoundResponse({ description: 'Order not found.' })
  @ApiResponse({
    status: 409,
    description: 'The generated box code conflicted; retry the request.',
  })
  create(@Body() dto: CreateBoxDto, @CurrentUser() user: AuthenticatedUser) {
    return this.boxesService.create(dto, user);
  }

  @Get('qr/:qrPayload')
  @Roles(UserRole.ADMIN, UserRole.MOVER, UserRole.CUSTOMER)
  @ApiOperation({
    summary: 'Get box details from a QR code',
    description:
      'Authentication and access to the owning or assigned order are required. Scan the generated QR image to obtain the payload; the payload alone does not grant access.',
  })
  @ApiParam({
    name: 'qrPayload',
    description: 'The random payload embedded in the box QR code.',
    example: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  })
  @ApiForbiddenResponse({ description: 'The box is outside your orders.' })
  @ApiNotFoundResponse({ description: 'Box not found.' })
  @ApiOkResponse({
    description:
      'The response uses the success/message/data envelope and contains only safe box fields, with no customer or order details.',
    schema: {
      example: {
        success: true,
        message: 'Request completed successfully',
        data: {
          boxCode: 'KGB-123-BOX-1',
          boxName: 'Kitchen Box',
          room: 'Kitchen',
          isFragile: true,
          contents: ['Plates', 'Glasses'],
          status: 'PENDING',
        },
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
    summary: 'Generate or retrieve a private box QR image',
    description:
      'The account must have access to the order. The QR image is generated when needed and returned as a signed URL that expires after five minutes.',
  })
  @ApiParam({
    name: 'id',
    description: 'Box UUID returned by GET /boxes.',
    example: 'c0a80123-4567-489a-8abc-123456789012',
  })
  @ApiOkResponse({
    description:
      'The response uses the success/message/data envelope. The signed image URL expires after five minutes; the actual expiresAt value differs for each request.',
    schema: {
      example: {
        success: true,
        message: 'Request completed successfully',
        data: {
          boxId: 'c0a80123-4567-489a-8abc-123456789012',
          boxCode: 'KGB-123-BOX-1',
          imageUrl:
            'https://res.cloudinary.com/example/signed-private-image.png',
          expiresAt:
            '<ISO-8601 timestamp about five minutes after the response>',
        },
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
    summary: 'Update box details',
    description:
      'Use this after booking to complete the box name, room, fragile flag, and contents. A CUSTOMER must own the order, or a MOVER must be assigned to it. IDs, QR data, and execution status cannot be changed here.',
  })
  @ApiParam({
    name: 'id',
    description: 'Box UUID returned by GET /boxes.',
    example: 'c0a80123-4567-489a-8abc-123456789012',
  })
  @ApiBody({
    type: UpdateBoxDto,
    schema: {
      example: {
        boxName: 'Kitchen Box',
        room: 'Kitchen',
        isFragile: true,
        contents: ['Plates', 'Glasses'],
      },
    },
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
    summary: 'Get accessible box details',
    description:
      'Returns box details without the private QR payload or Cloudinary identifiers. CUSTOMER can access only boxes for their orders; MOVER can access only boxes for assigned orders.',
  })
  @ApiParam({
    name: 'id',
    description: 'Box UUID returned by GET /boxes.',
    example: 'c0a80123-4567-489a-8abc-123456789012',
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
