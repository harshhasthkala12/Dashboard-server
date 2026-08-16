import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ProductQueryDto } from './product-query.dto';

describe('ProductQueryDto', () => {
  it('converts valid query primitives, including false booleans', async () => {
    const dto = plainToInstance(ProductQueryDto, {
      page: '2',
      limit: '10',
      minPrice: '500',
      maxPrice: '2000',
      isAvailable: 'false',
      isFeatured: 'true',
    });
    await expect(validate(dto)).resolves.toHaveLength(0);
    expect(dto).toEqual(
      expect.objectContaining({
        page: 2,
        limit: 10,
        minPrice: 500,
        maxPrice: 2000,
        isAvailable: false,
        isFeatured: true,
      }),
    );
  });

  it.each([
    { category: 'invalid-id' },
    { status: 'unknown' },
    { isAvailable: 'yes' },
    { minPrice: '-1' },
    { sortBy: 'unknown' },
    { sortOrder: 'newest' },
  ])('rejects invalid query values: %o', async (input) => {
    const dto = plainToInstance(ProductQueryDto, input);
    await expect(validate(dto)).resolves.not.toHaveLength(0);
  });
});
