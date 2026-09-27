import type { Types } from 'mongoose';

export interface HamperImage {
  url: string;
  altText?: string;
  position: number;
}

export interface HamperCustomization {
  text: boolean;
  images: boolean;
  spotifyLink: boolean;
}

export interface HamperItem {
  product: Types.ObjectId | string;
  quantity: number;
  customization: HamperCustomization;
}

export interface Hamper {
  hamperId: string;
  name: string;
  slug: string;
  shortDescription?: string;
  longDescription?: string;
  images: HamperImage[];
  products: HamperItem[];
  pricing: number;
  tags: string[];
  status: string;
  isAvailable: boolean;
  isFeatured: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface HamperPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface HamperListData {
  hampers: Hamper[];
  pagination: HamperPagination;
}

export interface HamperSuccessResponse<T> {
  success: true;
  timestamp: string;
  data: T;
}

export interface HamperErrorResponse {
  success: false;
  timestamp: string;
  error: {
    code: HamperErrorCode;
    message: string;
  };
}

export type HamperErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'HAMPER_NOT_FOUND'
  | 'HAMPER_CONFLICT'
  | 'INTERNAL_SERVER_ERROR';
