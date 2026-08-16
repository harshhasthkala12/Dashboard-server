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

@Injectable()
export class CategoriesService {
  constructor(
    @InjectModel(Category.name)
    private readonly categoryModel: Model<CategoryDocument>,
    @InjectModel(Product.name)
    private readonly productModel: Model<ProductDocument>,
  ) {}

  findAll() {
    return this.categoryModel
      .find()
      .sort({ sortOrder: 1, name: 1 })
      .lean()
      .exec();
  }

  async findOne(id: string) {
    this.validateId(id);
    const category = await this.categoryModel.findById(id).lean().exec();
    if (!category) throw new NotFoundException('Category not found');
    return category;
  }

  async create(dto: CreateCategoryDto) {
    try {
      const category = await this.categoryModel.create({ ...dto, image: null });
      return await this.refreshImage(category._id);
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
        .exec();
      if (!category) throw new NotFoundException('Category not found');
      return category;
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      this.handleWriteError(error);
    }
  }

  async remove(id: string) {
    this.validateId(id);
    const category = await this.categoryModel
      .findByIdAndDelete(id)
      .lean()
      .exec();
    if (!category) throw new NotFoundException('Category not found');
    return category;
  }

  private async refreshImage(categoryId: Types.ObjectId) {
    const image = await this.getImage(categoryId);
    return this.categoryModel
      .findByIdAndUpdate(
        categoryId,
        { image },
        { new: true, runValidators: true },
      )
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
