import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { HAMPER_STATUS } from '../schemas/hamper.schema';

export enum HamperSortBy {
  CREATED_AT = 'createdAt',
  PRICING = 'pricing',
  NAME = 'name',
}

export enum HamperSortOrder {
  ASC = 'asc',
  DESC = 'desc',
}

const toBoolean = ({ value }: { value: unknown }) => {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return value;
};

export class HamperQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;

  @ApiPropertyOptional({ example: 'celebration' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  @ApiPropertyOptional({ enum: HAMPER_STATUS, example: HAMPER_STATUS.ACTIVE })
  @IsOptional()
  @IsEnum(HAMPER_STATUS)
  status?: (typeof HAMPER_STATUS)[keyof typeof HAMPER_STATUS];

  @ApiPropertyOptional({ type: Boolean, example: true })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  isAvailable?: boolean;

  @ApiPropertyOptional({ type: Boolean, example: false })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  isFeatured?: boolean;

  @ApiPropertyOptional({ enum: HamperSortBy, default: HamperSortBy.CREATED_AT })
  @IsEnum(HamperSortBy)
  sortBy: HamperSortBy = HamperSortBy.CREATED_AT;

  @ApiPropertyOptional({
    enum: HamperSortOrder,
    default: HamperSortOrder.DESC,
  })
  @IsEnum(HamperSortOrder)
  sortOrder: HamperSortOrder = HamperSortOrder.DESC;
}
