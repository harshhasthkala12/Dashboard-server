import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateCategoryDto } from './create-category.dto';
import { UpdateCategoryDto } from './update-category.dto';

describe('Category DTOs', () => {
  it.each([CreateCategoryDto, UpdateCategoryDto])(
    'does not accept sortOrder through %p',
    async (Dto) => {
      const dto = plainToInstance(Dto, {
        name: 'Decor',
        slug: 'decor',
        sortOrder: 1,
      });
      const errors = await validate(dto, {
        whitelist: true,
        forbidNonWhitelisted: true,
      });
      expect(errors.some(({ property }) => property === 'sortOrder')).toBe(
        true,
      );
    },
  );

  it.each([CreateCategoryDto, UpdateCategoryDto])(
    'does not accept ancestors through %p',
    async (Dto) => {
      const dto = plainToInstance(Dto, {
        name: 'Decor',
        slug: 'decor',
        ancestors: ['507f1f77bcf86cd799439011'],
      });
      const errors = await validate(dto, {
        whitelist: true,
        forbidNonWhitelisted: true,
      });
      expect(errors.some(({ property }) => property === 'ancestors')).toBe(
        true,
      );
    },
  );

  it.each([CreateCategoryDto, UpdateCategoryDto])(
    'accepts a non-negative integer level through %p',
    async (Dto) => {
      const dto = plainToInstance(Dto, {
        name: 'Decor',
        slug: 'decor',
        level: 3,
      });
      await expect(
        validate(dto, { whitelist: true, forbidNonWhitelisted: true }),
      ).resolves.toHaveLength(0);
    },
  );
});
