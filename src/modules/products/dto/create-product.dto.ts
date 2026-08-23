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
import type {
  Product,
  ProductAttribute,
  ProductCustomization,
  ProductImage,
  ProductRating,
  ProductSeo,
  ProductVariant,
} from '../contracts/product.contract';

export class ProductImageDto {
  @ApiProperty({
    description: 'Firebase download URL returned by POST /products/images',
    example:
      'https://firebasestorage.googleapis.com/v0/b/example.firebasestorage.app/o/product_images%2FAbC123xyz0%2Fimage1.jpg?alt=media&token=example-token',
  })
  @IsString()
  url!: ProductImage['url'];
  @ApiPropertyOptional({ example: 'Handmade product' })
  @IsOptional()
  @IsString()
  altText?: ProductImage['altText'];
  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  position?: ProductImage['position'];
}

export class ProductVariantDto {
  @ApiProperty({ example: "HHK-000001" })
  @IsString()
  sku!: ProductVariant["sku"];

  @ApiProperty({ example: "Standard" })
  @IsString()
  name!: ProductVariant["name"];

  @ApiPropertyOptional({ example: { Size: "Medium", Color: "Blue" } })
  @IsOptional()
  @IsObject()
  attributes?: ProductVariant["attributes"];

  @ApiPropertyOptional({ example: 999 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  price?: ProductVariant["price"];

  @ApiPropertyOptional({ example: "https://firebasestorage.googleapis.com/..." })
  @IsOptional()
  @IsString()
  // Optional: @IsUrl()
  imageUrl?: ProductVariant["imageUrl"];

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  stockReference?: ProductVariant["stockReference"];

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: ProductVariant["isActive"];
}

export class ProductAttributeDto {
  @ApiProperty({ example: 'Color' })
  @IsString()
  name!: ProductAttribute['name'];
  @ApiProperty({ example: ['Blue', 'Red'] })
  @IsArray()
  @IsString({ each: true })
  values!: ProductAttribute['values'];
}

export class ProductCustomizationDto {
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  text?: ProductCustomization['text'];
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  images?: ProductCustomization['images'];
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  spotifyLink?: ProductCustomization['spotifyLink'];
}

export class ProductSeoDto {
  @ApiPropertyOptional() @IsOptional() @IsString() title?: ProductSeo['title'];
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: ProductSeo['description'];
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  keywords?: ProductSeo['keywords'];
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  canonicalUrl?: ProductSeo['canonicalUrl'];
}

export class ProductRatingDto {
  @ApiPropertyOptional({ minimum: 0, maximum: 5 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(5)
  average?: ProductRating['average'];
  @ApiPropertyOptional({ example: { '5': 10, '4': 2 } })
  @IsOptional()
  @IsObject()
  distribution?: ProductRating['distribution'];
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
  productId?: Product['productId'];
  @ApiProperty({ example: 'Handmade Photo Frame' })
  @IsString()
  name!: Product['name'];
  @ApiProperty({ example: 'handmade-photo-frame' })
  @IsString()
  slug!: Product['slug'];
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  shortDescription?: Product['shortDescription'];
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  longDescription?: Product['longDescription'];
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
  @ApiPropertyOptional({ type: ProductCustomizationDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ProductCustomizationDto)
  customization?: ProductCustomizationDto;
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
