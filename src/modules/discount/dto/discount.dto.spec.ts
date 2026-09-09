import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateDiscountDto } from './create-discount.dto';
import {
  DiscountQueryDto,
  DiscountSortBy,
  SortOrder,
} from './discount-query.dto';
import { UpdateDiscountDto } from './update-discount.dto';

const valid = {
  title: 'Diwali Offer',
  discountMode: 'FLAT',
  discountType: 'AMOUNT',
  value: 200,
  startAt: '2026-10-01T00:00:00.000Z',
  endAt: '2026-10-10T00:00:00.000Z',
};
const options = { whitelist: true, forbidNonWhitelisted: true };

describe('Discount DTOs', () => {
  it('accepts a valid offer and trims the title', async () => {
    const dto = plainToInstance(CreateDiscountDto, {
      ...valid,
      title: '  Diwali Offer  ',
    });
    await expect(validate(dto, options)).resolves.toHaveLength(0);
    expect(dto.title).toBe('Diwali Offer');
  });

  it.each([
    { title: undefined },
    { title: '   ' },
    { discountMode: 'unknown' },
    { discountType: 'unknown' },
    { value: 0 },
    { value: 0.5 },
    { value: -1 },
    { value: '200' },
    { value: Infinity },
    { discountType: 'PERCENTAGE', value: 101 },
    { startAt: 'invalid' },
    { startAt: '2026-02-30T00:00:00Z' },
    { endAt: valid.startAt },
    { endAt: '2026-09-01T00:00:00Z' },
    { endAt: undefined },
    { discountId: 'DISC-9999' },
    { status: 'STOPPED' },
  ])('rejects invalid creation %j', async (changes) => {
    await expect(
      validate(
        plainToInstance(CreateDiscountDto, { ...valid, ...changes }),
        options,
      ),
    ).resolves.not.toHaveLength(0);
  });

  it.each([1, 100])('accepts percentage boundary %s', async (value) => {
    await expect(
      validate(
        plainToInstance(CreateDiscountDto, {
          ...valid,
          discountType: 'PERCENTAGE',
          value,
        }),
        options,
      ),
    ).resolves.toHaveLength(0);
  });

  it('allows partial updates and rejects null or immutable fields', async () => {
    await expect(
      validate(
        plainToInstance(UpdateDiscountDto, { title: 'New title' }),
        options,
      ),
    ).resolves.toHaveLength(0);
    await expect(
      validate(
        plainToInstance(UpdateDiscountDto, { endAt: valid.endAt }),
        options,
      ),
    ).resolves.toHaveLength(0);
    for (const field of Object.keys(valid)) {
      await expect(
        validate(
          plainToInstance(UpdateDiscountDto, { [field]: null }),
          options,
        ),
      ).resolves.not.toHaveLength(0);
    }
    await expect(
      validate(
        plainToInstance(UpdateDiscountDto, { discountId: 'DISC-0002' }),
        options,
      ),
    ).resolves.not.toHaveLength(0);
  });

  it('transforms pagination and validates query enums', async () => {
    const dto = plainToInstance(DiscountQueryDto, { page: '2', limit: '10' });
    await expect(validate(dto, options)).resolves.toHaveLength(0);
    expect(dto).toMatchObject({
      page: 2,
      limit: 10,
      sortBy: DiscountSortBy.CREATED_AT,
      sortOrder: SortOrder.DESC,
    });
    for (const changes of [
      { page: 0 },
      { limit: 101 },
      { status: 'invalid' },
      { sortBy: 'title' },
      { sortOrder: 'invalid' },
    ]) {
      await expect(
        validate(plainToInstance(DiscountQueryDto, changes), options),
      ).resolves.not.toHaveLength(0);
    }
  });
});
