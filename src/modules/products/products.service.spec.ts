import { BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';
import {
  ProductQueryDto,
  ProductSortBy,
  ProductSortOrder,
} from './dto/product-query.dto';
import { ProductsService } from './products.service';
import { PRODUCT_STATUS } from './schemas/product.schema';

describe('ProductsService listing', () => {
  const exec = jest.fn();
  const lean = jest.fn(() => ({ exec }));
  const limit = jest.fn(() => ({ lean }));
  const skip = jest.fn(() => ({ limit }));
  const sort = jest.fn(() => ({ skip }));
  const find = jest.fn(() => ({ sort }));
  const countExec = jest.fn();
  const countDocuments = jest.fn(() => ({ exec: countExec }));
  const service = new ProductsService({ find, countDocuments } as never);

  beforeEach(() => {
    jest.clearAllMocks();
    exec.mockResolvedValue([{ productId: 'AbC123xyz0' }]);
    countExec.mockResolvedValue(21);
  });

  it('returns the requested paginated response with default sorting', async () => {
    const result = await service.findAll(new ProductQueryDto());
    expect(find).toHaveBeenCalledWith({});
    expect(sort).toHaveBeenCalledWith({ createdAt: -1 });
    expect(skip).toHaveBeenCalledWith(0);
    expect(limit).toHaveBeenCalledWith(20);
    expect(result).toEqual({
      products: [{ productId: 'AbC123xyz0' }],
      pagination: { page: 1, limit: 20, total: 21, totalPages: 2 },
    });
  });

  it('searches only name, slug, productId, and variant SKU', async () => {
    await service.findAll(
      Object.assign(new ProductQueryDto(), { search: 'photo.+' }),
    );
    const filter = find.mock.calls[0][0] as {
      $or: Array<Record<string, RegExp>>;
    };
    expect(filter.$or.map((condition) => Object.keys(condition)[0])).toEqual([
      'name',
      'slug',
      'productId',
      'variants.sku',
    ]);
    expect(filter.$or[0].name.source).toBe('photo\\.\\+');
  });

  it('combines all supported filters and applies them to countDocuments', async () => {
    const category = new Types.ObjectId().toString();
    const query = Object.assign(new ProductQueryDto(), {
      search: 'frame',
      category,
      status: PRODUCT_STATUS.ACTIVE,
      isAvailable: true,
      isFeatured: false,
      minPrice: 500,
      maxPrice: 3000,
      page: 2,
      limit: 10,
      sortBy: ProductSortBy.PRICING,
      sortOrder: ProductSortOrder.ASC,
    });
    await service.findAll(query);

    const filter = find.mock.calls[0][0] as Record<string, unknown>;
    expect(filter).toEqual(
      expect.objectContaining({
        category: new Types.ObjectId(category),
        status: PRODUCT_STATUS.ACTIVE,
        isAvailable: true,
        isFeatured: false,
        pricing: { $gte: 500, $lte: 3000 },
      }),
    );
    expect(countDocuments).toHaveBeenCalledWith(filter);
    expect(sort).toHaveBeenCalledWith({ pricing: 1 });
    expect(skip).toHaveBeenCalledWith(10);
  });

  it('rejects an inverted price range without querying', async () => {
    await expect(
      service.findAll(
        Object.assign(new ProductQueryDto(), {
          minPrice: 2000,
          maxPrice: 500,
        }),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(find).not.toHaveBeenCalled();
  });
});
