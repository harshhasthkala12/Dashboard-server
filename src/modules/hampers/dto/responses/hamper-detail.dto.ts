import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { ProductImage } from '../../../products/contracts/product.contract';
import { ProductImageDto } from '../../../products/dto/create-product.dto';
import { HamperSummaryDto } from './hamper-summary.dto';
import type { ProductStatus } from './hamper-summary.dto';
import { PRODUCT_STATUS } from '../../../products/schemas/product.schema';

export class HamperDetailProductDto {
  @ApiProperty({ example: '507f1f77bcf86cd799439011' })
  _id!: string;

  @ApiProperty({ example: 'AbC123xyz0' })
  productId!: string;

  @ApiProperty({ example: 'Personalized Photo Frame' })
  name!: string;

  @ApiProperty({ type: [ProductImageDto] })
  images!: ProductImage[];

  @ApiProperty({ example: 1499, minimum: 0 })
  pricing!: number;

  @ApiProperty({ enum: PRODUCT_STATUS, example: PRODUCT_STATUS.ACTIVE })
  status!: ProductStatus;

  @ApiProperty({ example: true })
  isAvailable!: boolean;
}

export class HamperDetailCustomizationDto {
  @ApiProperty({ example: true })
  text!: boolean;

  @ApiProperty({ example: false })
  images!: boolean;

  @ApiProperty({ example: true })
  spotifyLink!: boolean;
}

export class HamperDetailItemDto {
  @ApiProperty({ type: HamperDetailProductDto })
  product!: HamperDetailProductDto;

  @ApiProperty({ example: 2, minimum: 1 })
  quantity!: number;

  @ApiProperty({ type: HamperDetailCustomizationDto })
  customization!: HamperDetailCustomizationDto;
}

export type HamperItemDto = HamperDetailItemDto;

export class HamperDetailDto extends HamperSummaryDto {
  @ApiPropertyOptional({ example: 'A detailed description of the hamper' })
  longDescription?: string;

  @ApiProperty({ type: [HamperDetailItemDto] })
  items!: HamperItemDto[];
}
