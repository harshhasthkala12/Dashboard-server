import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { ProductImage } from '../../../products/contracts/product.contract';
import { ProductImageDto } from '../../../products/dto/create-product.dto';
import { PRODUCT_STATUS } from '../../../products/schemas/product.schema';

export type ProductStatus =
  (typeof PRODUCT_STATUS)[keyof typeof PRODUCT_STATUS];

export class HamperSummaryDto {
  @ApiProperty({ example: '507f1f77bcf86cd799439011' })
  _id!: string;

  @ApiProperty({ example: 'HmP123xyz0' })
  hamperId!: string;

  @ApiProperty({ example: 'Celebration Gift Hamper' })
  name!: string;

  @ApiProperty({ example: 'celebration-gift-hamper' })
  slug!: string;

  @ApiPropertyOptional({ example: 'A curated handmade gift hamper' })
  shortDescription?: string;

  @ApiProperty({ type: [ProductImageDto] })
  images!: ProductImage[];

  @ApiProperty({ example: 2499, minimum: 0 })
  pricing!: number;

  @ApiProperty({ enum: PRODUCT_STATUS, example: PRODUCT_STATUS.ACTIVE })
  status!: ProductStatus;

  @ApiProperty({ example: true })
  isAvailable!: boolean;

  @ApiProperty({ example: false })
  isFeatured!: boolean;

  @ApiProperty({ type: [String], example: ['gift', 'celebration'] })
  tags!: string[];

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;
}
