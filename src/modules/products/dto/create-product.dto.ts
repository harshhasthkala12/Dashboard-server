import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsMongoId,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { PRODUCT_STATUS } from '../schemas/product.schema';

export class ProductImageDto {
  @ApiProperty({
    description: 'Firebase download URL returned by POST /products/images',
    example:
      'https://firebasestorage.googleapis.com/v0/b/example.firebasestorage.app/o/product_images%2FAbC123xyz0%2Fimage1.jpg?alt=media&token=example-token',
  })
  @IsString()
  url!: string;
  @ApiPropertyOptional({ example: 'Handmade product' })
  @IsOptional()
  @IsString()
  altText?: string;
  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  position?: number;
}

export class ProductVariantDto {
  @ApiProperty({ example: 'HHK-000001' }) @IsString() sku!: string;
  @ApiProperty({ example: 'Standard' }) @IsString() name!: string;
  @ApiPropertyOptional({ example: { Size: 'Medium', Color: 'Blue' } })
  @IsOptional()
  @IsObject()
  attributes?: Record<string, string>;
  @ApiPropertyOptional({ example: 999 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  price?: number;
  @ApiPropertyOptional({ example: 1299 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  compareAtPrice?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() imageUrl?: string;
  @ApiPropertyOptional() @IsOptional() @IsMongoId() stockReference?: string;
  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ProductAttributeDto {
  @ApiProperty({ example: 'Color' }) @IsString() name!: string;
  @ApiProperty({ example: ['Blue', 'Red'] })
  @IsArray()
  @IsString({ each: true })
  values!: string[];
}

export class ProductSpecificationDto {
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  text?: boolean;
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  images?: boolean;
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  spotify_link?: boolean;
}

export class ProductSeoDto {
  @ApiPropertyOptional() @IsOptional() @IsString() title?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  keywords?: string[];
  @ApiPropertyOptional() @IsOptional() @IsString() canonicalUrl?: string;
}

export class ProductRatingDto {
  @ApiPropertyOptional({ minimum: 0, maximum: 5 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(5)
  average?: number;
  @ApiPropertyOptional({ example: { '5': 10, '4': 2 } })
  @IsOptional()
  @IsObject()
  distribution?: Record<string, number>;
}

export class CreateProductDto {
  @ApiPropertyOptional({
    description:
      '10-character alphanumeric ID generated before image upload and reused in POST /products/images. If omitted, the backend generates one when the product is created.',
    example: 'AbC123xyz0',
  })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9]{10}$/)
  productId?: string;
  @ApiProperty({ example: 'Handmade Photo Frame' }) @IsString() name!: string;
  @ApiProperty({ example: 'handmade-photo-frame' }) @IsString() slug!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() shortDescription?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() longDescription?: string;
  @ApiProperty({
    description: 'Existing Category ObjectId',
    example: '507f1f77bcf86cd799439011',
  })
  @IsMongoId()
  category!: string;
  @ApiPropertyOptional({ type: [ProductImageDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ProductImageDto)
  images?: ProductImageDto[];
  @ApiPropertyOptional({ type: [ProductVariantDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ProductVariantDto)
  variants?: ProductVariantDto[];
  @ApiPropertyOptional({ type: [ProductAttributeDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ProductAttributeDto)
  attributes?: ProductAttributeDto[];
  @ApiPropertyOptional({ type: ProductSpecificationDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ProductSpecificationDto)
  specifications?: ProductSpecificationDto;
  @ApiProperty({ example: 999, minimum: 0 })
  @IsNumber()
  @Min(0)
  pricing!: number;
  @ApiPropertyOptional() @IsOptional() @IsMongoId() stockReference?: string;
  @ApiPropertyOptional({ type: ProductSeoDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ProductSeoDto)
  seo?: ProductSeoDto;
  @ApiPropertyOptional({ enum: PRODUCT_STATUS, default: PRODUCT_STATUS.DRAFT })
  @IsOptional()
  @IsEnum(PRODUCT_STATUS)
  status?: string;
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];
  @ApiPropertyOptional({ type: ProductRatingDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ProductRatingDto)
  ratings?: ProductRatingDto;
  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  reviewCount?: number;
  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isAvailable?: boolean;
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isFeatured?: boolean;
}
