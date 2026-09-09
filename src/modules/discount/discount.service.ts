import {
  BadRequestException,
  Injectable,
  NotFoundException,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection, mongo } from 'mongoose';
import { CreateDiscountDto } from './dto/create-discount.dto';
import { DiscountQueryDto, SortOrder } from './dto/discount-query.dto';
import { UpdateDiscountDto } from './dto/update-discount.dto';
import {
  DiscountMode,
  DiscountStatus,
  DiscountType,
} from './enums/discount.enum';

interface DiscountDocument {
  _id: mongo.ObjectId;
  discountId: string;
  title: string;
  discountMode: DiscountMode;
  discountType: DiscountType;
  value: number;
  startAt: Date;
  endAt: Date;
  status: DiscountStatus;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class DiscountService implements OnModuleInit {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  async onModuleInit() {
    const collection = this.connection.collection('discounts');
    await collection.createIndex({ discountId: 1 }, { unique: true });
    await collection.createIndex({ status: 1 });
    await collection.createIndex({ startAt: 1 });
    await collection.createIndex({ endAt: 1 });
  }

  async create(dto: CreateDiscountDto) {
    const startAt = new Date(dto.startAt);
    const endAt = new Date(dto.endAt);
    this.validateDiscount(dto.discountType, dto.value, startAt, endAt);
    const collection = this.connection.collection('discounts');
    for (let attempt = 0; attempt < 10; attempt++) {
      const latest = (await collection.findOne(
        { discountId: { $regex: '^DISC-[0-9]{4,}$' } },
        {
          sort: { discountId: -1 },
          collation: { locale: 'en', numericOrdering: true },
          projection: { discountId: 1 },
        },
      )) as Pick<DiscountDocument, 'discountId'> | null;
      const sequence = latest ? Number(latest.discountId.slice(5)) + 1 : 1;
      if (!Number.isSafeInteger(sequence))
        throw new ServiceUnavailableException('Discount number limit reached');
      const now = new Date();
      const discount = {
        discountId: `DISC-${String(sequence).padStart(4, '0')}`,
        title: dto.title,
        discountMode: dto.discountMode,
        discountType: dto.discountType,
        value: dto.value,
        startAt,
        endAt,
        status: this.resolveStatus(
          { startAt, endAt, status: DiscountStatus.ACTIVE },
          now,
        ),
        createdAt: now,
        updatedAt: now,
      };
      try {
        const result = await collection.insertOne(discount);
        return { ...discount, _id: result.insertedId };
      } catch (error) {
        if ((error as { code?: number }).code !== 11000) throw error;
      }
    }
    throw new ServiceUnavailableException(
      'Unable to allocate a unique discount; retry',
    );
  }

  async findAll(query: DiscountQueryDto) {
    const now = new Date();
    const filter: Record<string, unknown> = {};
    const search = query.search?.trim();
    if (search)
      filter.title = new RegExp(
        search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
        'i',
      );
    if (query.status === DiscountStatus.STOPPED) {
      filter.status = DiscountStatus.STOPPED;
    } else if (query.status) {
      filter.status = { $ne: DiscountStatus.STOPPED };
      if (query.status === DiscountStatus.SCHEDULED)
        filter.startAt = { $gt: now };
      if (query.status === DiscountStatus.EXPIRED) {
        filter.startAt = { $lte: now };
        filter.endAt = { $lt: now };
      }
      if (query.status === DiscountStatus.ACTIVE) {
        filter.startAt = { $lte: now };
        filter.endAt = { $gte: now };
      }
    }
    const sort: Record<string, 1 | -1> = {
      [query.sortBy]: query.sortOrder === SortOrder.ASC ? 1 : -1,
      _id: 1,
    };
    const collection = this.connection.collection('discounts');
    const [documents, total] = await Promise.all([
      collection
        .find(filter)
        .sort(sort)
        .skip((query.page - 1) * query.limit)
        .limit(query.limit)
        .toArray(),
      collection.countDocuments(filter),
    ]);
    const discounts = (documents as DiscountDocument[]).map((discount) => ({
      ...discount,
      status: this.resolveStatus(discount, now),
    }));
    return {
      discounts,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async findOne(discountId: string) {
    const discount = (await this.connection
      .collection('discounts')
      .findOne({ discountId })) as DiscountDocument | null;
    if (!discount) throw new NotFoundException('Discount not found');
    return { ...discount, status: this.resolveStatus(discount, new Date()) };
  }

  async update(discountId: string, dto: UpdateDiscountDto) {
    const updates: Record<string, unknown> = {};
    if (dto.title !== undefined) updates.title = dto.title;
    if (dto.discountMode !== undefined) updates.discountMode = dto.discountMode;
    if (dto.discountType !== undefined) updates.discountType = dto.discountType;
    if (dto.value !== undefined) updates.value = dto.value;
    if (dto.startAt !== undefined) updates.startAt = new Date(dto.startAt);
    if (dto.endAt !== undefined) updates.endAt = new Date(dto.endAt);
    if (Object.keys(updates).length === 0)
      throw new BadRequestException(
        'At least one editable field must be provided',
      );
    const collection = this.connection.collection('discounts');
    for (let attempt = 0; attempt < 10; attempt++) {
      const current = (await collection.findOne({
        discountId,
      })) as DiscountDocument | null;
      if (!current) throw new NotFoundException('Discount not found');
      this.validateDiscount(
        dto.discountType ?? current.discountType,
        dto.value ?? current.value,
        dto.startAt === undefined ? current.startAt : new Date(dto.startAt),
        dto.endAt === undefined ? current.endAt : new Date(dto.endAt),
      );
      // Match the fields used in validation so concurrent edits cannot invalidate it.
      const discount = (await collection.findOneAndUpdate(
        {
          _id: current._id,
          discountType: current.discountType,
          value: current.value,
          startAt: current.startAt,
          endAt: current.endAt,
        },
        { $set: { ...updates, updatedAt: new Date() } },
        { returnDocument: 'after' },
      )) as DiscountDocument | null;
      if (discount)
        return {
          ...discount,
          status: this.resolveStatus(discount, new Date()),
        };
    }
    throw new ServiceUnavailableException(
      'Discount was modified concurrently; retry',
    );
  }

  async stop(discountId: string) {
    const discount = (await this.connection
      .collection('discounts')
      .findOneAndUpdate(
        { discountId },
        { $set: { status: DiscountStatus.STOPPED, updatedAt: new Date() } },
        { returnDocument: 'after' },
      )) as DiscountDocument | null;
    if (!discount) throw new NotFoundException('Discount not found');
    return { ...discount, status: this.resolveStatus(discount, new Date()) };
  }

  async resume(discountId: string) {
    const now = new Date();
    const discount = (await this.connection
      .collection('discounts')
      .findOneAndUpdate(
        { discountId },
        [
          {
            $set: {
              status: {
                $switch: {
                  branches: [
                    {
                      case: { $gt: ['$startAt', now] },
                      then: DiscountStatus.SCHEDULED,
                    },
                    {
                      case: { $lt: ['$endAt', now] },
                      then: DiscountStatus.EXPIRED,
                    },
                  ],
                  default: DiscountStatus.ACTIVE,
                },
              },
              updatedAt: now,
            },
          },
        ],
        { returnDocument: 'after' },
      )) as DiscountDocument | null;
    if (!discount) throw new NotFoundException('Discount not found');
    return { ...discount, status: this.resolveStatus(discount, new Date()) };
  }

  async remove(discountId: string) {
    const discount = await this.connection
      .collection('discounts')
      .findOneAndDelete({ discountId });
    if (!discount) throw new NotFoundException('Discount not found');
    return { deleted: true, discountId };
  }

  private resolveStatus(
    discount: Pick<DiscountDocument, 'status' | 'startAt' | 'endAt'>,
    now: Date,
  ): DiscountStatus {
    if (discount.status === DiscountStatus.STOPPED)
      return DiscountStatus.STOPPED;
    if (now < discount.startAt) return DiscountStatus.SCHEDULED;
    if (now > discount.endAt) return DiscountStatus.EXPIRED;
    return DiscountStatus.ACTIVE;
  }

  private validateDiscount(
    type: DiscountType,
    value: number,
    startAt: Date,
    endAt: Date,
  ) {
    if (
      !Number.isFinite(value) ||
      value < 1 ||
      (type === DiscountType.PERCENTAGE && value > 100)
    )
      throw new BadRequestException(
        'Amount must be at least 1; percentage must be between 1 and 100',
      );
    if (
      !Number.isFinite(startAt.getTime()) ||
      !Number.isFinite(endAt.getTime()) ||
      endAt <= startAt
    )
      throw new BadRequestException('endAt must be after startAt');
  }
}
