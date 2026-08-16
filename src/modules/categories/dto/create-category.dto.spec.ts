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
});
