import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { AdminOrderQueryDto, SortOrder } from './dto/admin-order-query.dto';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';

const PRIVATE_ORDER_FIELDS = {
  accessTokenHash: 0,
  idempotencyKeyHash: 0,
  requestFingerprint: 0,
} as const;

@Injectable()
export class OrdersService {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  async findAll(query: AdminOrderQueryDto) {
    const filter = this.buildFilter(query);
    const sort: Record<string, 1 | -1> = {
      [query.sortBy]: query.sortOrder === SortOrder.ASC ? 1 : -1,
    };
    const collection = this.connection.collection('orders');
    const skip = (query.page - 1) * query.limit;
    const [orders, total] = await Promise.all([
      collection
        .find(filter, { projection: PRIVATE_ORDER_FIELDS })
        .sort(sort)
        .skip(skip)
        .limit(query.limit)
        .toArray(),
      collection.countDocuments(filter),
    ]);

    return {
      orders,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async findOne(orderNumber: string) {
    const order = await this.connection
      .collection('orders')
      .findOne({ orderNumber }, { projection: PRIVATE_ORDER_FIELDS });
    if (!order) throw new NotFoundException('Order not found');
    return order;
  }

  async count() {
    return {
      count: await this.connection.collection('orders').countDocuments(),
    };
  }

  async updateStatus(orderNumber: string, dto: UpdateOrderStatusDto) {
    if (dto.status === undefined && dto.paymentStatus === undefined)
      throw new BadRequestException(
        'At least one of status or paymentStatus must be provided',
      );

    const updates: Record<string, string> = {};
    if (dto.status !== undefined) updates.status = dto.status;
    if (dto.paymentStatus !== undefined)
      updates['payment.status'] = dto.paymentStatus;
    const order = await this.connection
      .collection('orders')
      .findOneAndUpdate(
        { orderNumber },
        { $set: updates },
        { returnDocument: 'after', projection: PRIVATE_ORDER_FIELDS },
      );
    if (!order) throw new NotFoundException('Order not found');
    return order;
  }

  async remove(orderNumber: string) {
    const order = await this.connection
      .collection('orders')
      .findOneAndDelete({ orderNumber });
    if (!order) throw new NotFoundException('Order not found');
    return { deleted: true, orderNumber };
  }

  async removeByCustomer(customerName: string) {
    const result = await this.connection
      .collection('orders')
      .deleteMany({ 'customer.customerName': customerName });
    return { deletedCount: result.deletedCount };
  }

  private buildFilter(query: AdminOrderQueryDto): Record<string, unknown> {
    if (query.month && (query.from || query.to))
      throw new BadRequestException('month cannot be combined with from or to');
    if (
      query.minPrice !== undefined &&
      query.maxPrice !== undefined &&
      query.minPrice > query.maxPrice
    )
      throw new BadRequestException('minPrice cannot exceed maxPrice');

    const filter: Record<string, unknown> = {};
    const createdAt = this.dateFilter(query);
    if (createdAt) filter.createdAt = createdAt;
    if (query.minPrice !== undefined || query.maxPrice !== undefined) {
      filter['pricing.grandTotal'] = {
        ...(query.minPrice === undefined ? {} : { $gte: query.minPrice }),
        ...(query.maxPrice === undefined ? {} : { $lte: query.maxPrice }),
      };
    }
    if (query.status) filter.status = query.status;
    if (query.paymentMethod) filter['payment.method'] = query.paymentMethod;
    if (query.paymentStatus) filter['payment.status'] = query.paymentStatus;
    const search = query.search?.trim();
    if (search) {
      const pattern = new RegExp(this.escapeRegExp(search), 'i');
      filter.$or = [
        { orderNumber: pattern },
        { 'customer.customerName': pattern },
        { 'customer.guestEmail': pattern },
        { 'customer.guestPhone': pattern },
      ];
    }
    return filter;
  }

  private dateFilter(query: AdminOrderQueryDto) {
    if (query.month) {
      const [year, month] = query.month.split('-').map(Number);
      if (month < 1 || month > 12)
        throw new BadRequestException('month must be a valid YYYY-MM value');
      return {
        $gte: new Date(Date.UTC(year, month - 1, 1)),
        $lt: new Date(Date.UTC(year, month, 1)),
      };
    }
    if (!query.from && !query.to) return undefined;
    const from = query.from ? this.parseDate(query.from, 'from') : undefined;
    const to = query.to ? this.parseDate(query.to, 'to') : undefined;
    if (from && to && from > to)
      throw new BadRequestException('from cannot be after to');
    return {
      ...(from ? { $gte: from } : {}),
      ...(to ? { $lt: new Date(to.getTime() + 86_400_000) } : {}),
    };
  }

  private parseDate(value: string, field: string): Date {
    const date = new Date(`${value}T00:00:00.000Z`);
    if (
      Number.isNaN(date.getTime()) ||
      date.toISOString().slice(0, 10) !== value
    )
      throw new BadRequestException(`${field} must be a valid YYYY-MM-DD date`);
    return date;
  }

  private escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}
