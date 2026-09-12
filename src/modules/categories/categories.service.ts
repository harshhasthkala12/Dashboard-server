import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { StorageService, UploadedImage } from '../../firebase/storage.service';
import { Product, ProductDocument } from '../products/schemas/product.schema';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { Category, CategoryDocument } from './schemas/category.schema';

const CATEGORY_FIELDS =
  'name slug description image seo parent children level isActive createdAt updatedAt';

@Injectable()
export class CategoriesService {
  constructor(
    @InjectModel(Category.name)
    private readonly categoryModel: Model<CategoryDocument>,
    @InjectModel(Product.name)
    private readonly productModel: Model<ProductDocument>,
    private readonly storageService: StorageService,
  ) { }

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

  async findParents() {
    return this.categoryModel
      .find({ level: { $ne: 0 } })
      .select(CATEGORY_FIELDS)
      .populate({
        path: 'children',
        select: 'name slug level image isActive',
      })
      .lean()
      .exec();
  }

  async create(dto: CreateCategoryDto) {
    try {
      const category = await this.categoryModel.create({
        ...dto,
        children: dto.children?.map(id => new Types.ObjectId(id)) ?? [],
      });

      if (category.parent) {
        await this.categoryModel.findByIdAndUpdate(category.parent, {
          $addToSet: { children: category._id },
        });
      }

      if (dto.children?.length) {
        await this.categoryModel.updateMany(
          { _id: { $in: dto.children } },
          { $set: { parent: category._id } },
        );
      }
      return this.withProductCount(category.toObject());
    } catch (error) {
      this.handleWriteError(error);
    }
  }

  async update(id: string, dto: UpdateCategoryDto) {
    this.validateId(id);

    try {
      const existing = await this.categoryModel
        .findById(id)
        .select('parent children')
        .exec();

      if (!existing) {
        throw new NotFoundException('Category not found');
      }

      // Parent sync
      const parentWasSupplied = dto.parent !== undefined;
      const oldParent = existing.parent;
      const newParent =
        dto.parent !== undefined
          ? dto.parent
            ? new Types.ObjectId(dto.parent)
            : null
          : oldParent;

      const parentChanged =
        parentWasSupplied &&
        (oldParent?.toString() ?? null) !== (newParent?.toString() ?? null);

      // Children sync
      const childrenWasSupplied = dto.children !== undefined;

      const oldChildren = (existing.children ?? []).map((child) =>
        child.toString(),
      );

      const newChildren = dto.children ?? oldChildren;

      const removedChildren = oldChildren.filter(
        (child) => !newChildren.includes(child),
      );

      const addedChildren = newChildren.filter(
        (child) => !oldChildren.includes(child),
      );

      // Update category document
      const updatePayload: Record<string, any> = { ...dto };

      if (childrenWasSupplied) {
        updatePayload.children = newChildren.map(
          (child) => new Types.ObjectId(child),
        );
      }

      const category = await this.categoryModel
        .findByIdAndUpdate(id, updatePayload, {
          new: true,
          runValidators: true,
        })
        .select(CATEGORY_FIELDS)
        .exec();

      if (!category) {
        throw new NotFoundException('Category not found');
      }

      // Update parent references
      if (parentChanged) {
        if (oldParent) {
          await this.categoryModel.findByIdAndUpdate(oldParent, {
            $pull: { children: category._id },
          });
        }

        if (newParent) {
          await this.categoryModel.findByIdAndUpdate(newParent, {
            $addToSet: { children: category._id },
          });
        }
      }

      // Update child references
      if (childrenWasSupplied) {
        if (removedChildren.length) {
          await this.categoryModel.updateMany(
            { _id: { $in: removedChildren } },
            { $set: { parent: null } },
          );
        }

        if (addedChildren.length) {
          await this.categoryModel.updateMany(
            { _id: { $in: addedChildren } },
            { $set: { parent: category._id } },
          );
        }
      }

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

    await Promise.all([
      this.categoryModel
        .updateMany(
          { parent: category._id },
          { $set: { parent: null } },
        )
        .exec(),
      this.categoryModel
        .updateMany({ parent: category._id }, { $set: { parent: null } })
        .exec(),
    ]);

    return this.withProductCount(category);
  }

  async uploadImage(id: string, file: UploadedImage) {
    this.validateId(id);
    const exists = await this.categoryModel.exists({ _id: id });
    if (!exists) throw new NotFoundException('Category not found');

    const uploaded = await this.storageService.uploadCategoryImage(id, file);
    const category = await this.categoryModel
      .findByIdAndUpdate(
        id,
        { image: { url: uploaded.url } },
        { new: true, runValidators: true },
      )
      .select(CATEGORY_FIELDS)
      .exec();
    if (!category) throw new NotFoundException('Category not found');

    return {
      message: 'Category image uploaded successfully',
      image: category.image,
    };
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
