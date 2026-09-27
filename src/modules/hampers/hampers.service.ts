import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, QueryFilter, Types } from 'mongoose';
import { Product, ProductDocument } from '../products/schemas/product.schema';
import { CreateHamperDto } from './dto/create-hamper.dto';
import { HamperQueryDto, HamperSortOrder } from './dto/hamper-query.dto';
import { UpdateHamperDto } from './dto/update-hamper.dto';
import { Hamper, HamperDocument } from './schemas/hamper.schema';

const HAMPER_PRODUCT_FIELDS = [
  '_id',
  'productId',
  'name',
  'images',
  'pricing',
  'status',
  'isAvailable',
].join(' ');

@Injectable()
export class HampersService {
  constructor(
    @InjectModel(Hamper.name)
    private readonly hamperModel: Model<HamperDocument>,
    @InjectModel(Product.name)
    private readonly productModel: Model<ProductDocument>,
  ) {}

  async findAll(query: HamperQueryDto) {
    const filter: QueryFilter<Hamper> = {};
    const search = query.search?.trim();
    if (search) {
      const pattern = new RegExp(this.escapeRegExp(search), 'i');
      filter.$or = [
        { name: pattern },
        { slug: pattern },
        { hamperId: pattern },
      ];
    }
    if (query.status) filter.status = query.status;
    if (query.isAvailable !== undefined) filter.isAvailable = query.isAvailable;
    if (query.isFeatured !== undefined) filter.isFeatured = query.isFeatured;

    const skip = (query.page - 1) * query.limit;
    const [hampers, total] = await Promise.all([
      this.hamperModel
        .find(filter)
        .sort({
          [query.sortBy]: query.sortOrder === HamperSortOrder.ASC ? 1 : -1,
        })
        .skip(skip)
        .limit(query.limit)
        .lean()
        .exec(),
      this.hamperModel.countDocuments(filter).exec(),
    ]);

    return {
      hampers,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async findOne(id: string) {
    this.validateId(id);
    const hamper = await this.hamperModel
      .findById(id)
      .populate({
        path: 'products.product',
        select: HAMPER_PRODUCT_FIELDS,
      })
      .lean()
      .exec();
    if (!hamper) throw new NotFoundException('Hamper not found');
    return hamper;
  }

  async create(dto: CreateHamperDto) {
    await this.validateProducts(dto.products);
    try {
      return await this.hamperModel.create(dto);
    } catch (error) {
      this.handleWriteError(error);
    }
  }

  async update(id: string, dto: UpdateHamperDto) {
    this.validateId(id);
    if (dto.products) await this.validateProducts(dto.products);

    try {
      const hamper = await this.hamperModel
        .findByIdAndUpdate(id, dto, { new: true, runValidators: true })
        .exec();
      if (!hamper) throw new NotFoundException('Hamper not found');
      return hamper;
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      this.handleWriteError(error);
    }
  }

  async remove(id: string) {
    this.validateId(id);
    const hamper = await this.hamperModel.findByIdAndDelete(id).lean().exec();
    if (!hamper) throw new NotFoundException('Hamper not found');
    return hamper;
  }

  private validateId(id: string) {
    if (!Types.ObjectId.isValid(id))
      throw new BadRequestException('Invalid hamper ID');
  }

  private async validateProducts(products: Array<{ product: string }>) {
    const productIds = [...new Set(products.map(({ product }) => product))];
    if (productIds.some((productId) => !Types.ObjectId.isValid(productId)))
      throw new BadRequestException('Invalid product ID');

    const count = await this.productModel
      .countDocuments({
        _id: {
          $in: productIds.map((productId) => new Types.ObjectId(productId)),
        },
      })
      .exec();
    if (count !== productIds.length)
      throw new BadRequestException('One or more products were not found');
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
      throw new ConflictException('Hamper slug or hamperId already exists');
    }
    const message =
      error instanceof Error ? error.message : 'Invalid hamper data';
    throw new BadRequestException(message);
  }
}
