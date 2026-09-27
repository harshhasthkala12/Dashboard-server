import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CustomersService } from './customers.service';

const productResponseSchema = {
  type: 'object' as const,
  additionalProperties: true,
  properties: {
    _id: { type: 'string' as const, example: '507f1f77bcf86cd799439011' },
    productId: { type: 'string' as const, example: 'AbC123xyz0' },
    name: { type: 'string' as const, example: 'Personalized Photo Frame' },
    category: {
      type: 'string' as const,
      example: '507f1f77bcf86cd799439013',
    },
    images: {
      type: 'array' as const,
      items: {
        type: 'object' as const,
        properties: {
          url: { type: 'string' as const },
          altText: { type: 'string' as const },
          position: { type: 'number' as const },
        },
      },
    },
    pricing: { type: 'number' as const, example: 1499 },
    status: { type: 'string' as const, example: 'active' },
    isAvailable: { type: 'boolean' as const, example: true },
    isFeatured: { type: 'boolean' as const, example: false },
  },
};

const customerResponseSchema = {
  type: 'object' as const,
  properties: {
    _id: { type: 'string' as const, example: '507f1f77bcf86cd799439012' },
    name: { type: 'string' as const, example: 'Customer' },
    phone: { type: 'string' as const, example: '+919876543210' },
  },
};

@ApiTags('Customers')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
@UseGuards(JwtAuthGuard)
@Controller('admin/customers')
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Get()
  @ApiOperation({
    summary: 'List customers with order counts and populated wishlists',
  })
  @ApiOkResponse({
    description: 'All registered customers and their wishlists',
    schema: {
      type: 'array',
      items: {
        ...customerResponseSchema,
        properties: {
          ...customerResponseSchema.properties,
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
          ordersCount: { type: 'number', example: 4 },
          wishlistCount: { type: 'number', example: 2 },
          wishlist: { type: 'array', items: productResponseSchema },
        },
      },
    },
  })
  findAll() {
    return this.customersService.findAll();
  }

  @Get(':customerId/wishlist')
  @ApiOperation({ summary: 'Get one customer and their populated wishlist' })
  @ApiParam({ name: 'customerId', example: '507f1f77bcf86cd799439012' })
  @ApiOkResponse({
    description: 'Customer identity and wishlist products',
    schema: {
      type: 'object',
      properties: {
        customer: customerResponseSchema,
        products: { type: 'array', items: productResponseSchema },
      },
    },
  })
  @ApiBadRequestResponse({ description: 'Invalid customer ID' })
  @ApiNotFoundResponse({ description: 'Customer not found' })
  findWishlist(@Param('customerId') customerId: string) {
    return this.customersService.findWishlist(customerId);
  }
}
