import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Product, ProductDocument } from '../products/schemas/product.schema';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { Category, CategoryDocument } from './schemas/category.schema';

const CATEGORY_FIELDS =
  'name slug description image seo parent ancestors level isActive createdAt updatedAt';

@Injectable()
export class CategoriesService {
  constructor(
    @InjectModel(Category.name)
    private readonly categoryModel: Model<CategoryDocument>,
    @InjectModel(Product.name)
    private readonly productModel: Model<ProductDocument>,
  ) {}

  async findAll() {
    const categories = await this.categoryModel
      .find()
      .select(CATEGORY_FIELDS)
      .lean()
      .exec();
    if (categories.length === 0) return [];

    const counts = await this.productModel.aggregate<{
      _id: Types.ObjectId;
      productCount: number;
    }>([
      { $match: { category: { $in: categories.map(({ _id }) => _id) } } },
      { $group: { _id: '$category', productCount: { $sum: 1 } } },
    ]);
    const countByCategory = new Map(
      counts.map(({ _id, productCount }) => [_id.toString(), productCount]),
    );
    return categories.map((category) => ({
      ...category,
      productCount: countByCategory.get(category._id.toString()) ?? 0,
    }));
  }

  async findOne(id: string) {
    this.validateId(id);
    const category = await this.categoryModel
      .findById(id)
      .select(CATEGORY_FIELDS)
      .lean()
      .exec();
    if (!category) throw new NotFoundException('Category not found');
    return this.withProductCount(category);
  }

  async count() {
    return { count: await this.categoryModel.countDocuments().exec() };
  }

  async create(dto: CreateCategoryDto) {
    try {
      const category = await this.categoryModel.create({ ...dto, image: null });
      const created = await this.refreshImage(category._id);
      if (!created) throw new NotFoundException('Category not found');
      return this.withProductCount(created.toObject());
    } catch (error) {
      this.handleWriteError(error);
    }
  }

  async update(id: string, dto: UpdateCategoryDto) {
    this.validateId(id);
    const categoryId = new Types.ObjectId(id);

    try {
      const image = await this.getImage(categoryId);
      const category = await this.categoryModel
        .findByIdAndUpdate(
          id,
          { ...dto, image },
          { new: true, runValidators: true },
        )
        .select(CATEGORY_FIELDS)
        .exec();
      if (!category) throw new NotFoundException('Category not found');
      return this.withProductCount(category.toObject());
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      this.handleWriteError(error);
    }
  }

  async remove(id: string) {
    this.validateId(id);
    const category = await this.categoryModel
      .findByIdAndDelete(id)
      .select(CATEGORY_FIELDS)
      .lean()
      .exec();
    if (!category) throw new NotFoundException('Category not found');
    return this.withProductCount(category);
  }

  private async refreshImage(categoryId: Types.ObjectId) {
    const image = await this.getImage(categoryId);
    return this.categoryModel
      .findByIdAndUpdate(
        categoryId,
        { image },
        { new: true, runValidators: true },
      )
      .select(CATEGORY_FIELDS)
      .exec();
  }

  private async getImage(categoryId: Types.ObjectId) {
    const product = await this.productModel
      .findOne({ category: categoryId })
      .sort({ _id: 1 })
      .select('images')
      .lean()
      .exec();
    const url = product?.images?.[0]?.url;
    return url ? { url } : null;
  }

  private async withProductCount<T extends { _id: Types.ObjectId }>(
    category: T,
  ): Promise<T & { productCount: number }> {
    const productCount = await this.productModel
      .countDocuments({ category: category._id })
      .exec();
    return { ...category, productCount };
  }

  private validateId(id: string) {
    if (!Types.ObjectId.isValid(id))
      throw new BadRequestException('Invalid category ID');
  }

  private handleWriteError(error: unknown): never {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 11000
    ) {
      throw new ConflictException('Category slug already exists');
    }
    const message =
      error instanceof Error ? error.message : 'Invalid category data';
    throw new BadRequestException(message);
  }
}
