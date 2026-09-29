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
import { BLOG_STATUS } from '../schemas/blog.schema';

export enum BlogSortOrder {
  ASC = 'asc',
  DESC = 'desc',
}

export class BlogQueryDto {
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

  @ApiPropertyOptional({ example: 'wedding' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  @ApiPropertyOptional({ enum: BLOG_STATUS })
  @IsOptional()
  @IsEnum(BLOG_STATUS)
  status?: (typeof BLOG_STATUS)[keyof typeof BLOG_STATUS];

  @ApiPropertyOptional({ enum: BlogSortOrder, default: BlogSortOrder.DESC })
  @IsEnum(BlogSortOrder)
  sort: BlogSortOrder = BlogSortOrder.DESC;
}
