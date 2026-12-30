import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Matches,
  Min,
  ValidateNested,
} from 'class-validator';

export class ReviewImageDto {
  @ApiProperty()
  @IsUrl({ require_protocol: true, protocols: ['https'] })
  url!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  altText?: string;
}

export class CreateReviewDto {
  @ApiProperty({ description: 'Product MongoDB ObjectId' })
  @IsMongoId()
  product_id!: string;

  @ApiPropertyOptional({ description: 'Required for guest reviews' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(200)
  customer_name?: string;

  @ApiProperty({ minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(5000)
  comment!: string;

  @ApiPropertyOptional({ type: [ReviewImageDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @ValidateNested({ each: true })
  @Type(() => ReviewImageDto)
  images?: ReviewImageDto[];
}

export class AdminCreateReviewDto extends CreateReviewDto {
  @ApiPropertyOptional({ description: 'Optional Customer association' })
  @IsOptional()
  @IsMongoId()
  customer_id?: string;
}

export class EditReviewDto {
  @ApiPropertyOptional({ minimum: 1, maximum: 5 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  rating?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(5000)
  comment?: string;

  @ApiPropertyOptional({ type: [ReviewImageDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @ValidateNested({ each: true })
  @Type(() => ReviewImageDto)
  images?: ReviewImageDto[];
}

export class ReviewQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({ default: 20, maximum: 100 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;

  @ApiPropertyOptional({ enum: ['newest', 'highest'] })
  @IsOptional()
  @IsIn(['newest', 'highest'])
  sort?: 'newest' | 'highest';
}

export class AdminReviewQueryDto extends ReviewQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  product_id?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  customer_name?: string;
}
