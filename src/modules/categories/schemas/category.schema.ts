import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

@Schema({ _id: false })
export class CategoryImage {
  @Prop({ required: true, trim: true }) url!: string;
}

@Schema({ _id: false })
export class CategorySeo {
  @Prop({ trim: true }) title?: string;
  @Prop({ trim: true }) description?: string;
  @Prop({ type: [String], default: [] }) keywords!: string[];
}

const categoryImageSchema = SchemaFactory.createForClass(CategoryImage);
const categorySeoSchema = SchemaFactory.createForClass(CategorySeo);

@Schema({ timestamps: true, collection: 'categories' })
export class Category {
  @Prop({ required: true, trim: true }) name!: string;
  @Prop({ required: true, trim: true, lowercase: true }) slug!: string;
  @Prop({ trim: true }) description?: string;
  @Prop({ type: categoryImageSchema, default: null })
  image!: CategoryImage | null;
  @Prop({ type: categorySeoSchema, default: () => ({}) }) seo!: CategorySeo;
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: Category.name,
    default: null,
  })
  parent!: Types.ObjectId | null;
  @Prop({
    type: [MongooseSchema.Types.ObjectId],
    ref: Category.name,
    default: [],
  })
  ancestors!: Types.ObjectId[];
  @Prop({ default: 0, min: 0 }) level!: number;
  @Prop({ default: 0 }) sortOrder!: number;
  @Prop({ default: true }) isActive!: boolean;
  createdAt!: Date;
  updatedAt!: Date;
}

export type CategoryDocument = HydratedDocument<Category>;
export const CategorySchema = SchemaFactory.createForClass(Category);

CategorySchema.index(
  { slug: 1 },
  { unique: true, name: 'category_slug_unique' },
);
CategorySchema.index(
  { parent: 1, isActive: 1, sortOrder: 1 },
  { name: 'category_children_listing' },
);
CategorySchema.index(
  { ancestors: 1, isActive: 1 },
  { name: 'category_subtree' },
);
CategorySchema.index(
  { isActive: 1, level: 1 },
  { name: 'category_level_listing' },
);
CategorySchema.index(
  { name: 'text', description: 'text', 'seo.keywords': 'text' },
  {
    name: 'category_text_search',
    weights: { name: 10, 'seo.keywords': 5, description: 2 },
  },
);
CategorySchema.index(
  { isActive: 1, level: 1, sortOrder: 1, name: 1 },
  { name: 'category_tree_listing' },
);
