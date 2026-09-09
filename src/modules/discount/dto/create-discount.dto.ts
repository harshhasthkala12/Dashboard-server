import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsString,
  Min,
  Validate,
} from 'class-validator';
import { DiscountMode, DiscountType } from '../enums/discount.enum';
import {
  DiscountPeriodConstraint,
  DiscountValueConstraint,
} from './discount-validation';

export class CreateDiscountDto {
  @ApiProperty({ example: 'Diwali Offer' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  title: string;

  @ApiProperty({ enum: DiscountMode, example: DiscountMode.FLAT })
  @IsEnum(DiscountMode)
  discountMode: DiscountMode;

  @ApiProperty({ enum: DiscountType, example: DiscountType.AMOUNT })
  @IsEnum(DiscountType)
  discountType: DiscountType;

  @ApiProperty({
    example: 200,
    minimum: 1,
    description:
      'Amount must be at least 1; percentage must be between 1 and 100',
  })
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(1)
  @Validate(DiscountValueConstraint)
  value: number;

  @ApiProperty({ example: '2026-10-01T00:00:00.000Z', format: 'date-time' })
  @IsDateString({ strict: true })
  startAt: string;

  @ApiProperty({
    example: '2026-10-10T23:59:59.000Z',
    format: 'date-time',
    description: 'Must be after startAt',
  })
  @IsDateString({ strict: true })
  @Validate(DiscountPeriodConstraint)
  endAt: string;
}
