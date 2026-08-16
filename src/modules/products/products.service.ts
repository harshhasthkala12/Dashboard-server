import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, QueryFilter, Types } from 'mongoose';
import { CreateProductDto } from './dto/create-product.dto';
import { ProductQueryDto, ProductSortOrder } from './dto/product-query.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { Product, ProductDocument } from './schemas/product.schema';

@Injectable()
export class ProductsService {
  constructor(
    @InjectModel(Product.name)
    private readonly productModel: Model<ProductDocument>,
  ) {}

  async findAll(query: ProductQueryDto) {
    if (
      query.minPrice !== undefined &&
      query.maxPrice !== undefined &&
      query.minPrice > query.maxPrice
    )
      throw new BadRequestException('minPrice cannot exceed maxPrice');

    const filter: QueryFilter<Product> = {};
    const search = query.search?.trim();
    if (search) {
      const pattern = new RegExp(this.escapeRegExp(search), 'i');
      filter.$or = [
        { name: pattern },
        { slug: pattern },
        { productId: pattern },
        { 'variants.sku': pattern },
      ];
    }
    if (query.category) filter.category = new Types.ObjectId(query.category);
    if (query.status) filter.status = query.status;
    if (query.isAvailable !== undefined) filter.isAvailable = query.isAvailable;
    if (query.isFeatured !== undefined) filter.isFeatured = query.isFeatured;
    if (query.minPrice !== undefined || query.maxPrice !== undefined) {
      filter.pricing = {
        ...(query.minPrice === undefined ? {} : { $gte: query.minPrice }),
        ...(query.maxPrice === undefined ? {} : { $lte: query.maxPrice }),
      };
    }

    const skip = (query.page - 1) * query.limit;
    const [products, total] = await Promise.all([
      this.productModel
        .find(filter)
        .sort({
          [query.sortBy]: query.sortOrder === ProductSortOrder.ASC ? 1 : -1,
        })
        .skip(skip)
        .limit(query.limit)
        .lean()
        .exec(),
      this.productModel.countDocuments(filter).exec(),
    ]);
    return {
      products,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async getStats() {
    const [totalProducts, activeProducts] = await Promise.all([
      this.productModel.countDocuments().exec(),
      this.productModel.countDocuments({ status: 'active' }).exec(),
    ]);

    return {
      totalProducts,
      activeProducts,
    };
  }

  async findOne(id: string) {
    this.validateId(id);
    const product = await this.productModel.findById(id).lean().exec();
    if (!product) throw new NotFoundException('Product not found');
    return product;
  }

  async create(dto: CreateProductDto) {
    try {
      return await this.productModel.create(dto);
    } catch (error) {
      this.handleWriteError(error);
    }
  }

  async update(id: string, dto: UpdateProductDto) {
    this.validateId(id);
    try {
      const product = await this.productModel
        .findByIdAndUpdate(id, dto, { new: true, runValidators: true })
        .exec();
      if (!product) throw new NotFoundException('Product not found');
      return product;
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      this.handleWriteError(error);
    }
  }

  async remove(id: string) {
    this.validateId(id);
    const product = await this.productModel.findByIdAndDelete(id).lean().exec();
    if (!product) throw new NotFoundException('Product not found');
    return product;
  }

  private validateId(id: string) {
    if (!Types.ObjectId.isValid(id))
      throw new BadRequestException('Invalid product ID');
  }

  private escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  private handleWriteError(error: unknown): never {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 11000
    ) {
      throw new ConflictException('Product slug or variant SKU already exists');
    }
    const message =
      error instanceof Error ? error.message : 'Invalid product data';
    throw new BadRequestException(message);
  }
}
