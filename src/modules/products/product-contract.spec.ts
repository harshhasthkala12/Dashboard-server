import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateProductDto } from './dto/create-product.dto';
import { ProductExceptionFilter } from './filters/product-exception.filter';
import { productResponse } from './product-response';
import { ProductSchema } from './schemas/product.schema';

describe('Product canonical contract', () => {
  it('uses customization.spotifyLink in DTO validation and the schema', async () => {
    const dto = plainToInstance(CreateProductDto, {
      name: 'Frame',
      slug: 'frame',
      category: '507f1f77bcf86cd799439011',
      pricing: 100,
      customization: { text: false, images: false, spotifyLink: true },
    });

    await expect(validate(dto)).resolves.toHaveLength(0);
    expect(ProductSchema.path('customization.spotifyLink')).toBeDefined();
  });

  it('wraps successful data with a timestamp', () => {
    const response = productResponse({ name: 'Frame' });

    expect(response).toEqual({
      success: true,
      timestamp: expect.any(String),
      data: { name: 'Frame' },
    });
    expect(Number.isNaN(Date.parse(response.timestamp))).toBe(false);
  });

  it.each([
    [new BadRequestException('Invalid product ID'), 400, 'VALIDATION_ERROR'],
    [new UnauthorizedException(), 401, 'UNAUTHORIZED'],
    [new NotFoundException('Product not found'), 404, 'PRODUCT_NOT_FOUND'],
    [new ConflictException('Duplicate'), 409, 'PRODUCT_CONFLICT'],
    [new Error('database details'), 500, 'INTERNAL_SERVER_ERROR'],
  ])('maps exceptions to the canonical envelope', (exception, status, code) => {
    const json = jest.fn();
    const statusFn = jest.fn(() => ({ json }));
    const host = {
      switchToHttp: () => ({ getResponse: () => ({ status: statusFn }) }),
    };

    new ProductExceptionFilter().catch(exception, host as never);

    expect(statusFn).toHaveBeenCalledWith(status);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        timestamp: expect.any(String),
        error: expect.objectContaining({ code }),
      }),
    );
    if (status === 500) {
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: {
            code: 'INTERNAL_SERVER_ERROR',
            message: 'Internal server error',
          },
        }),
      );
    }
  });
});
