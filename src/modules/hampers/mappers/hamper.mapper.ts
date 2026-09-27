import type { ProductImage } from '../../products/contracts/product.contract';
import {
  HamperDetailDto,
  HamperDetailItemDto,
  HamperDetailProductDto,
} from '../dto/responses/hamper-detail.dto';
import {
  HamperSummaryDto,
  ProductStatus,
} from '../dto/responses/hamper-summary.dto';

interface HamperCustomizationSource {
  text: boolean;
  images: boolean;
  spotifyLink: boolean;
}

interface HamperProductSource {
  _id: unknown;
  productId: string;
  name: string;
  images: ProductImage[];
  pricing: number;
  status: ProductStatus;
  isAvailable: boolean;
}

interface HamperItemSource {
  product: HamperProductSource;
  quantity: number;
  customization: HamperCustomizationSource;
}

interface HamperSource {
  _id: unknown;
  hamperId: string;
  name: string;
  slug: string;
  shortDescription?: string;
  longDescription?: string;
  images: ProductImage[];
  products: HamperItemSource[];
  pricing: number;
  status: ProductStatus;
  isAvailable: boolean;
  isFeatured: boolean;
  tags: string[];
  createdAt: Date;
  updatedAt: Date;
}

interface MongooseDocumentLike {
  toObject(): unknown;
}

export function toHamperSummaryDto(hamper: unknown): HamperSummaryDto {
  const source = normalizeHamper(hamper);

  return {
    _id: String(source._id),
    hamperId: source.hamperId,
    name: source.name,
    slug: source.slug,
    shortDescription: source.shortDescription,
    images: source.images.map(toProductImage),
    pricing: source.pricing,
    status: source.status,
    isAvailable: source.isAvailable,
    isFeatured: source.isFeatured,
    tags: [...source.tags],
    createdAt: source.createdAt,
    updatedAt: source.updatedAt,
  };
}

export function toHamperDetailDto(hamper: unknown): HamperDetailDto {
  const source = normalizeHamper(hamper);

  return {
    ...toHamperSummaryDto(source),
    longDescription: source.longDescription,
    items: source.products.map(toHamperItemDto),
  };
}

function toHamperItemDto(item: HamperItemSource): HamperDetailItemDto {
  return {
    product: toHamperProductDto(item.product),
    quantity: item.quantity,
    customization: {
      text: item.customization.text,
      images: item.customization.images,
      spotifyLink: item.customization.spotifyLink,
    },
  };
}

function toHamperProductDto(
  product: HamperProductSource,
): HamperDetailProductDto {
  return {
    _id: String(product._id),
    productId: product.productId,
    name: product.name,
    images: product.images.map(toProductImage),
    pricing: product.pricing,
    status: product.status,
    isAvailable: product.isAvailable,
  };
}

function toProductImage(image: ProductImage): ProductImage {
  return {
    url: image.url,
    ...(image.altText === undefined ? {} : { altText: image.altText }),
    position: image.position,
  };
}

function normalizeHamper(hamper: unknown): HamperSource {
  const value = isMongooseDocument(hamper) ? hamper.toObject() : hamper;
  return value as HamperSource;
}

function isMongooseDocument(value: unknown): value is MongooseDocumentLike {
  return (
    typeof value === 'object' &&
    value !== null &&
    'toObject' in value &&
    typeof value.toObject === 'function'
  );
}
