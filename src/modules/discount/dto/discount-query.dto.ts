import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { DiscountStatus } from '../enums/discount.enum';

export enum DiscountSortBy {
  CREATED_AT = 'createdAt',
  START_AT = 'startAt',
}

export enum SortOrder {
  ASC = 'asc',
  DESC = 'desc',
}

export class DiscountQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;

  @ApiPropertyOptional({ example: 'Diwali', description: 'Search by title' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  @ApiPropertyOptional({ enum: DiscountStatus })
  @IsOptional()
  @IsEnum(DiscountStatus)
  status?: DiscountStatus;

  @ApiPropertyOptional({
    enum: DiscountSortBy,
    default: DiscountSortBy.CREATED_AT,
  })
  @IsEnum(DiscountSortBy)
  sortBy: DiscountSortBy = DiscountSortBy.CREATED_AT;

  @ApiPropertyOptional({ enum: SortOrder, default: SortOrder.DESC })
  @IsEnum(SortOrder)
  sortOrder: SortOrder = SortOrder.DESC;
}
