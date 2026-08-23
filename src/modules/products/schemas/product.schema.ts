import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import type {
  Product as ProductContract,
  ProductAttribute,
  ProductCustomization,
  ProductImage,
  ProductRating,
  ProductSeo,
  ProductVariant,
} from '../contracts/product.contract';

export const PRODUCT_STATUS = {
  DRAFT: 'draft',
  ACTIVE: 'active',
  INACTIVE: 'inactive',
  ARCHIVED: 'archived',
} as const;

const PRODUCT_ID_CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

export function generateProductId(): string {
  return Array.from(
    { length: 10 },
    () => PRODUCT_ID_CHARS[Math.floor(Math.random() * PRODUCT_ID_CHARS.length)],
  ).join('');
}

@Schema({ _id: false })
export class ProductImageSchema implements ProductImage {
  @Prop({ required: true, trim: true }) url!: string;
  @Prop({ trim: true }) altText?: string;
  @Prop({ default: 0, min: 0 }) position!: number;
}

@Schema({ _id: false })
export class ProductVariantSchema implements ProductVariant {
  @Prop({ required: true, trim: true, uppercase: true }) sku!: string;
  @Prop({ required: true, trim: true }) name!: string;
  @Prop({ type: Map, of: String, default: {} }) attributes!: Record<
    string,
    string
  >;
  @Prop({ min: 0 }) price?: number;
  @Prop({ trim: true }) imageUrl?: string;
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Inventory',
    select: false,
  })
  stockReference?: Types.ObjectId;
  @Prop({ default: true }) isActive!: boolean;
}

@Schema({ _id: false })
export class ProductAttributeSchema implements ProductAttribute {
  @Prop({ required: true, trim: true }) name!: string;
  @Prop({ type: [String], required: true, default: [] }) values!: string[];
}

@Schema({ _id: false })
export class ProductCustomizationSchema implements ProductCustomization {
  @Prop({ default: false }) text!: boolean;
  @Prop({ default: false }) images!: boolean;
  @Prop({ default: false }) spotifyLink!: boolean;
}

@Schema({ _id: false })
export class ProductSeoSchema implements ProductSeo {
  @Prop({ trim: true, maxlength: 70 }) title?: string;
  @Prop({ trim: true, maxlength: 170 }) description?: string;
  @Prop({ type: [String], default: [] }) keywords!: string[];
  @Prop({ trim: true }) canonicalUrl?: string;
}

@Schema({ _id: false })
export class ProductRatingSchema implements ProductRating {
  @Prop({ default: 0, min: 0, max: 5 }) average!: number;
  @Prop({ type: Map, of: Number, default: {} }) distribution!: Record<
    string,
    number
  >;
}

const imageSchema = SchemaFactory.createForClass(ProductImageSchema);
const variantSchema = SchemaFactory.createForClass(ProductVariantSchema);
const attributeSchema = SchemaFactory.createForClass(ProductAttributeSchema);
const customizationSchema = SchemaFactory.createForClass(
  ProductCustomizationSchema,
);
const seoSchema = SchemaFactory.createForClass(ProductSeoSchema);
const ratingSchema = SchemaFactory.createForClass(ProductRatingSchema);

@Schema({ timestamps: true, collection: 'products', versionKey: false })
export class Product implements ProductContract {
  @Prop({
    required: true,
    unique: true,
    sparse: true,
    match: /^[A-Za-z0-9]{10}$/,
    default: generateProductId,
  })
  productId!: string;
  @Prop({ required: true, trim: true, maxlength: 200 }) name!: string;
  @Prop({ required: true, trim: true, lowercase: true, maxlength: 220 })
  slug!: string;
  @Prop({ trim: true, maxlength: 500 }) shortDescription?: string;
  @Prop({ trim: true }) longDescription?: string;
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Category',
    required: true,
  })
  category!: Types.ObjectId;
  @Prop({ type: [imageSchema], default: [] }) images!: ProductImage[];
  @Prop({ type: [variantSchema], default: [] }) variants!: ProductVariant[];
  @Prop({ type: [attributeSchema], default: [] })
  attributes!: ProductAttribute[];
  @Prop({ type: customizationSchema, default: () => ({}) })
  customization!: ProductCustomization;
  @Prop({ required: true, min: 0 }) pricing!: number;
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Inventory',
    select: false,
  })
  stockReference?: Types.ObjectId;
  @Prop({ type: seoSchema, default: () => ({}) }) seo!: ProductSeo;
  @Prop({
    type: String,
    required: true,
    enum: Object.values(PRODUCT_STATUS),
    default: PRODUCT_STATUS.DRAFT,
  })
  status!: string;
  @Prop({ type: [String], default: [] }) tags!: string[];
  @Prop({ type: ratingSchema, default: () => ({}) }) ratings!: ProductRating;
  @Prop({ default: 0, min: 0 }) reviewCount!: number;
  @Prop({ default: true }) isAvailable!: boolean;
  @Prop({ default: false }) isFeatured!: boolean;
  createdAt!: Date;
  updatedAt!: Date;
}

export type ProductDocument = HydratedDocument<Product>;
export const ProductSchema = SchemaFactory.createForClass(Product);

ProductSchema.index({ slug: 1 }, { unique: true, name: 'product_slug_unique' });
ProductSchema.index({ category: 1 }, { name: 'product_category' });
ProductSchema.index({ status: 1 }, { name: 'product_status' });
ProductSchema.index(
  { 'variants.sku': 1 },
  { unique: true, sparse: true, name: 'product_variant_sku_unique' },
);
