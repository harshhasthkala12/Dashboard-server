import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DiscountService } from './discount.service';
import { CreateDiscountDto } from './dto/create-discount.dto';
import { DiscountQueryDto } from './dto/discount-query.dto';
import { UpdateDiscountDto } from './dto/update-discount.dto';
import {
  DiscountMode,
  DiscountStatus,
  DiscountType,
} from './enums/discount.enum';

const DISCOUNT_EXAMPLE = {
  _id: '507f1f77bcf86cd799439011',
  discountId: 'DISC-0001',
  title: 'Diwali Offer',
  discountMode: DiscountMode.FLAT,
  discountType: DiscountType.AMOUNT,
  value: 200,
  startAt: '2026-10-01T00:00:00.000Z',
  endAt: '2026-10-10T23:59:59.000Z',
  status: DiscountStatus.SCHEDULED,
  createdAt: '2026-09-08T12:00:00.000Z',
  updatedAt: '2026-09-08T12:00:00.000Z',
};

@ApiTags('Discounts')
@ApiBearerAuth()
@ApiUnauthorizedResponse()
@UseGuards(JwtAuthGuard)
@Controller('discounts')
export class DiscountController {
  constructor(private readonly discountService: DiscountService) {}

  @Post()
  @ApiOperation({ summary: 'Create a promotional discount' })
  @ApiBody({ type: CreateDiscountDto })
  @ApiCreatedResponse({
    description: 'Created discount',
    schema: { example: DISCOUNT_EXAMPLE },
  })
  @ApiBadRequestResponse({
    description: 'Invalid discount fields or time period',
  })
  create(@Body() dto: CreateDiscountDto) {
    return this.discountService.create(dto);
  }

  @Get()
  @ApiOperation({
    summary: 'List discounts',
    description:
      'Filters and returns statuses calculated at request time. STOPPED overrides dates; start and end instants are inclusive for ACTIVE.',
  })
  @ApiOkResponse({
    description: 'Paginated discounts',
    schema: {
      example: {
        discounts: [DISCOUNT_EXAMPLE],
        pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      },
    },
  })
  @ApiBadRequestResponse({ description: 'Invalid query parameters' })
  findAll(@Query() query: DiscountQueryDto) {
    return this.discountService.findAll(query);
  }

  @Get(':discountId')
  @ApiOperation({ summary: 'Get a discount with its current status' })
  @ApiParam({ name: 'discountId', example: 'DISC-0001' })
  @ApiOkResponse({
    description: 'Discount details',
    schema: { example: DISCOUNT_EXAMPLE },
  })
  @ApiNotFoundResponse({ description: 'Discount not found' })
  findOne(@Param('discountId') discountId: string) {
    return this.discountService.findOne(discountId);
  }

  @Patch(':discountId')
  @ApiOperation({
    summary: 'Edit a discount',
    description:
      'Edit title, discountMode, discountType, value, startAt, or endAt. Editing a stopped discount does not resume it.',
  })
  @ApiParam({ name: 'discountId', example: 'DISC-0001' })
  @ApiBody({ type: UpdateDiscountDto })
  @ApiOkResponse({
    description: 'Updated discount',
    schema: { example: DISCOUNT_EXAMPLE },
  })
  @ApiBadRequestResponse({
    description: 'Invalid or empty update, value, or time period',
  })
  @ApiNotFoundResponse({ description: 'Discount not found' })
  update(
    @Param('discountId') discountId: string,
    @Body() dto: UpdateDiscountDto,
  ) {
    return this.discountService.update(discountId, dto);
  }

  @Patch(':discountId/stop')
  @ApiOperation({ summary: 'Stop a discount immediately' })
  @ApiParam({ name: 'discountId', example: 'DISC-0001' })
  @ApiOkResponse({
    description: 'Stopped discount',
    schema: {
      example: { ...DISCOUNT_EXAMPLE, status: DiscountStatus.STOPPED },
    },
  })
  @ApiNotFoundResponse({ description: 'Discount not found' })
  stop(@Param('discountId') discountId: string) {
    return this.discountService.stop(discountId);
  }

  @Patch(':discountId/resume')
  @ApiOperation({
    summary: 'Resume a discount',
    description:
      'Clears the manual stop and recalculates ACTIVE, SCHEDULED, or EXPIRED from the time period.',
  })
  @ApiParam({ name: 'discountId', example: 'DISC-0001' })
  @ApiOkResponse({
    description: 'Discount with recalculated status',
    schema: { example: DISCOUNT_EXAMPLE },
  })
  @ApiNotFoundResponse({ description: 'Discount not found' })
  resume(@Param('discountId') discountId: string) {
    return this.discountService.resume(discountId);
  }

  @Delete(':discountId')
  @ApiOperation({ summary: 'Permanently delete a discount' })
  @ApiParam({ name: 'discountId', example: 'DISC-0001' })
  @ApiOkResponse({
    description: 'Discount deleted',
    schema: { example: { deleted: true, discountId: 'DISC-0001' } },
  })
  @ApiNotFoundResponse({ description: 'Discount not found' })
  remove(@Param('discountId') discountId: string) {
    return this.discountService.remove(discountId);
  }
}
