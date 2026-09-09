import {
  ValidationArguments,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { DiscountType } from '../enums/discount.enum';

@ValidatorConstraint({ name: 'discountValue', async: false })
export class DiscountValueConstraint implements ValidatorConstraintInterface {
  validate(value: unknown, args: ValidationArguments): boolean {
    const dto = args.object as { discountType?: DiscountType };
    return (
      dto.discountType !== DiscountType.PERCENTAGE ||
      (typeof value === 'number' && value >= 1 && value <= 100)
    );
  }

  defaultMessage(): string {
    return 'Percentage value must be between 1 and 100';
  }
}

@ValidatorConstraint({ name: 'discountPeriod', async: false })
export class DiscountPeriodConstraint implements ValidatorConstraintInterface {
  validate(value: unknown, args: ValidationArguments): boolean {
    const dto = args.object as { startAt?: string };
    // Partial updates are also checked against the stored dates in the service.
    if (dto.startAt === undefined) return true;
    return (
      typeof value === 'string' &&
      new Date(value).getTime() > new Date(dto.startAt).getTime()
    );
  }

  defaultMessage(): string {
    return 'endAt must be after startAt';
  }
}
