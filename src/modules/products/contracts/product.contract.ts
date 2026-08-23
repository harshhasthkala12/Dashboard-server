import type { Types } from 'mongoose';

export interface ProductImage {
  url: string;
  altText?: string;
  position: number;
}

export interface ProductVariant {
  sku: string;
  name: string;
  attributes: Record<string, string>;
  price?: number;
  imageUrl?: string;
  stockReference?: Types.ObjectId | string;
  isActive: boolean;
}

export interface ProductAttribute {
  name: string;
  values: string[];
}

export interface ProductCustomization {
  text: boolean;
  images: boolean;
  spotifyLink: boolean;
}

export interface ProductSeo {
  title?: string;
  description?: string;
  keywords: string[];
  canonicalUrl?: string;
}

export interface ProductRating {
  average: number;
  distribution: Record<string, number>;
}

export interface Product {
  productId: string;
  name: string;
  slug: string;
  shortDescription?: string;
  longDescription?: string;
  category: Types.ObjectId | string;
  images: ProductImage[];
  variants: ProductVariant[];
  attributes: ProductAttribute[];
  customization: ProductCustomization;
  pricing: number;
  stockReference?: Types.ObjectId | string;
  seo: ProductSeo;
  status: string;
  tags: string[];
  ratings: ProductRating;
  reviewCount: number;
  isAvailable: boolean;
  isFeatured: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface ProductPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ProductListData {
  products: Product[];
  pagination: ProductPagination;
}

export interface ProductSuccessResponse<T> {
  success: true;
  timestamp: string;
  data: T;
}

export interface ProductErrorResponse {
  success: false;
  timestamp: string;
  error: {
    code: ProductErrorCode;
    message: string;
  };
}

export type ProductErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'PRODUCT_NOT_FOUND'
  | 'PRODUCT_CONFLICT'
  | 'INTERNAL_SERVER_ERROR';

export interface UploadedProductImage {
  url: string;
  path: string;
}
