import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import type {
  Hamper as HamperContract,
  HamperCustomization,
  HamperImage,
  HamperItem,
} from '../interfaces/hamper.interface';

export const HAMPER_STATUS = {
  DRAFT: 'draft',
  ACTIVE: 'active',
  INACTIVE: 'inactive',
  ARCHIVED: 'archived',
} as const;

export const HAMPER_MAX_IMAGES = 20;
export const HAMPER_MAX_TAGS = 20;

const HAMPER_ID_CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

export function generateHamperId(): string {
  return Array.from(
    { length: 10 },
    () => HAMPER_ID_CHARS[Math.floor(Math.random() * HAMPER_ID_CHARS.length)],
  ).join('');
}

@Schema({ _id: false })
export class HamperImageSchema implements HamperImage {
  @Prop({ required: true, trim: true }) url!: string;
  @Prop({ trim: true }) altText?: string;
  @Prop({ default: 0, min: 0 }) position!: number;
}

@Schema({ _id: false })
export class HamperCustomizationSchema implements HamperCustomization {
  @Prop({ default: false }) text!: boolean;
  @Prop({ default: false }) images!: boolean;
  @Prop({ default: false }) spotifyLink!: boolean;
}

const imageSchema = SchemaFactory.createForClass(HamperImageSchema);
const customizationSchema = SchemaFactory.createForClass(
  HamperCustomizationSchema,
);

@Schema({ _id: false })
export class HamperItemSchema implements HamperItem {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Product',
    required: true,
  })
  product!: Types.ObjectId;

  @Prop({ required: true, min: 1 }) quantity!: number;

  @Prop({ type: customizationSchema, default: () => ({}) })
  customization!: HamperCustomization;
}

const hamperItemSchema = SchemaFactory.createForClass(HamperItemSchema);

@Schema({ timestamps: true, collection: 'hampers', versionKey: false })
export class Hamper implements HamperContract {
  @Prop({
    required: true,
    unique: true,
    sparse: true,
    match: /^[A-Za-z0-9]{10}$/,
    default: generateHamperId,
  })
  hamperId!: string;

  @Prop({ required: true, trim: true, maxlength: 200 }) name!: string;

  @Prop({ required: true, trim: true, lowercase: true, maxlength: 220 })
  slug!: string;

  @Prop({ trim: true, maxlength: 500 }) shortDescription?: string;

  @Prop({ trim: true }) longDescription?: string;

  @Prop({
    type: [imageSchema],
    default: [],
    validate: {
      validator: (images: HamperImage[]) => images.length <= HAMPER_MAX_IMAGES,
      message: `A hamper can contain at most ${HAMPER_MAX_IMAGES} images`,
    },
  })
  images!: HamperImage[];

  @Prop({
    type: [hamperItemSchema],
    required: true,
    validate: {
      validator: (products: HamperItem[]) => products.length >= 1,
      message: 'A hamper must contain at least one product',
    },
  })
  products!: HamperItem[];

  @Prop({ required: true, min: 0 }) pricing!: number;

  @Prop({
    type: [String],
    default: [],
    validate: {
      validator: (tags: string[]) => tags.length <= HAMPER_MAX_TAGS,
      message: `A hamper can contain at most ${HAMPER_MAX_TAGS} tags`,
    },
  })
  tags!: string[];

  @Prop({
    type: String,
    required: true,
    enum: Object.values(HAMPER_STATUS),
    default: HAMPER_STATUS.DRAFT,
  })
  status!: string;

  @Prop({ default: true }) isAvailable!: boolean;

  @Prop({ default: false }) isFeatured!: boolean;

  createdAt!: Date;
  updatedAt!: Date;
}

export type HamperDocument = HydratedDocument<Hamper>;
export const HamperSchema = SchemaFactory.createForClass(Hamper);

HamperSchema.index({ slug: 1 }, { unique: true, name: 'hamper_slug_unique' });
HamperSchema.index({ status: 1 }, { name: 'hamper_status' });
HamperSchema.index({ isFeatured: 1 }, { name: 'hamper_featured' });
HamperSchema.index({ 'products.product': 1 }, { name: 'hamper_product' });
