import {
  BadRequestException,
  Injectable,
  NotFoundException,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { createHash, randomBytes } from 'node:crypto';
import { DiscountType } from '../discount/enums/discount.enum';
import { AdminOrderQueryDto, SortOrder } from './dto/admin-order-query.dto';
import {
  CreateManualOrderDto,
  ManualOrderItemDto,
  ManualOrderPaymentDto,
} from './dto/create-manual-order.dto';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';
import { OrderStatus, PaymentMethod, PaymentStatus } from './enums/order.enum';

const PRIVATE_ORDER_FIELDS = {
  accessTokenHash: 0,
  idempotencyKeyHash: 0,
  requestFingerprint: 0,
} as const;

type UnknownRecord = Record<string, unknown>;

@Injectable()
export class OrdersService implements OnModuleInit {
  constructor(@InjectConnection() private readonly connection: Connection) { }

  async onModuleInit() {
    const collection = this.connection.collection('orders');
    const existingIndexes = await collection.listIndexes().toArray();

    const hasIndex = (
      key: Record<string, 1 | -1>,
      options: { unique?: boolean; sparse?: boolean } = {},
    ) =>
      existingIndexes.some(
        (index) =>
          JSON.stringify(index.key) === JSON.stringify(key) &&
          (options.unique === undefined || index.unique === options.unique) &&
          (options.sparse === undefined || index.sparse === options.sparse),
      );

    const tasks: Promise<string>[] = [];

    if (!hasIndex({ orderNumber: 1 }, { unique: true })) {
      tasks.push(collection.createIndex({ orderNumber: 1 }, { unique: true }));
    }

    if (!hasIndex({ createdAt: -1 })) {
      tasks.push(collection.createIndex({ createdAt: -1 }));
    }

    if (!hasIndex({ 'customer.guestPhone': 1 })) {
      tasks.push(collection.createIndex({ 'customer.guestPhone': 1 }));
    }

    if (!hasIndex({ 'customer.guestEmail': 1 }, { sparse: true })) {
      tasks.push(
        collection.createIndex(
          { 'customer.guestEmail': 1 },
          { sparse: true },
        ),
      );
    }

    if (!hasIndex({ status: 1, createdAt: -1 })) {
      tasks.push(collection.createIndex({ status: 1, createdAt: -1 }));
    }

    if (!hasIndex({ 'payment.status': 1, createdAt: -1 })) {
      tasks.push(
        collection.createIndex({ 'payment.status': 1, createdAt: -1 }),
      );
    }

    if (!hasIndex({ 'payment.method': 1, createdAt: -1 })) {
      tasks.push(
        collection.createIndex({ 'payment.method': 1, createdAt: -1 }),
      );
    }

    await Promise.all(tasks);
  }

  async createManualOrder(dto: CreateManualOrderDto) {
    const canonicalItems = dto.items.map((item) => this.canonicalizeItem(item));
    const pricing = {
      currency: 'INR',
      subtotal: dto.pricing.subtotal,
      discount: dto.pricing.discount ?? 0,
      shippingFee: dto.pricing.shippingFee ?? 0,
      grandTotal: dto.pricing.grandTotal,
    };

    const subtotalPaise = canonicalItems.reduce((total, item) => {
      const pricePaise = this.toPaise(item.variantSnapshot.price);
      const itemSubtotalPaise = this.toPaise(item.subtotal);
      const expectedSubtotal = item.quantity * pricePaise;
      if (
        !Number.isSafeInteger(expectedSubtotal) ||
        itemSubtotalPaise !== expectedSubtotal
      )
        throw new BadRequestException(
          'Item subtotal must equal quantity × variantSnapshot.price',
        );
      const nextTotal = total + itemSubtotalPaise;
      if (!Number.isSafeInteger(nextTotal))
        throw new BadRequestException('Pricing subtotal is too large');
      return nextTotal;
    }, 0);

    if (this.toPaise(pricing.subtotal) !== subtotalPaise)
      throw new BadRequestException(
        'Pricing subtotal must equal item subtotals',
      );

    const discountPaise = this.toPaise(pricing.discount);
    const shippingFeePaise = this.toPaise(pricing.shippingFee);
    const expectedGrandTotal = subtotalPaise - discountPaise + shippingFeePaise;
    if (
      expectedGrandTotal < 0 ||
      !Number.isSafeInteger(expectedGrandTotal) ||
      this.toPaise(pricing.grandTotal) !== expectedGrandTotal
    )
      throw new BadRequestException(
        'Grand total must equal subtotal − discount + shippingFee',
      );

    this.validateAppliedDiscount(dto, subtotalPaise, discountPaise);

    const collection = this.connection.collection('orders');
    for (let attempt = 0; attempt < 10; attempt++) {
      const now = new Date();
      const orderNumber = this.generateOrderNumber(now);
      const order = {
        orderNumber,
        accessTokenHash: this.hashRandomSecret(),
        idempotencyKeyHash: this.hashRandomSecret(),
        requestFingerprint: this.fingerprint(dto),
        customer: dto.customer,
        items: canonicalItems,
        pricing,
        ...(dto.appliedDiscount
          ? { appliedDiscount: dto.appliedDiscount }
          : {}),
        shipping: dto.shipping,
        billing: dto.billing,
        payment: this.buildPayment(
          dto.payment,
          pricing.grandTotal,
          orderNumber,
          now,
        ),
        status: dto.status ?? OrderStatus.PENDING,
        timeline: [
          { status: dto.status ?? OrderStatus.PENDING, timestamp: now },
        ],
        createdAt: now,
        updatedAt: now,
      };

      try {
        const result = await collection.insertOne(order);
        const created = await collection.findOne(
          { _id: result.insertedId },
          { projection: PRIVATE_ORDER_FIELDS },
        );
        return created ? this.normalizeOrderForRead(created) : created;
      } catch (error) {
        if (!this.isOrderNumberCollision(error, orderNumber)) throw error;
        // Every retry receives a fresh cryptographic order number and hashes.
      }
    }
    throw new ServiceUnavailableException(
      'Unable to allocate a unique order; retry',
    );
  }

  async findAll(query: AdminOrderQueryDto) {
    const filter = this.buildFilter(query);
    const sort: Record<string, 1 | -1> = {
      [query.sortBy]: query.sortOrder === SortOrder.ASC ? 1 : -1,
    };
    const collection = this.connection.collection('orders');
    const skip = (query.page - 1) * query.limit;
    const [documents, total] = await Promise.all([
      collection
        .find(filter, { projection: PRIVATE_ORDER_FIELDS })
        .sort(sort)
        .skip(skip)
        .limit(query.limit)
        .toArray(),
      collection.countDocuments(filter),
    ]);

    return {
      orders: documents.map((order) => this.normalizeOrderForRead(order)),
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
    return this.normalizeOrderForRead(order);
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

    const now = new Date();
    const updates: UnknownRecord = { updatedAt: now };
    if (dto.status !== undefined) {
      const existingTimeline = { $ifNull: ['$timeline', []] };
      const latestTimelineStatus = {
        $arrayElemAt: [{ $ifNull: ['$timeline.status', []] }, -1],
      };
      updates.status = dto.status;
      updates.timeline = {
        $cond: [
          {
            $and: [
              { $ne: ['$status', dto.status] },
              { $ne: [latestTimelineStatus, dto.status] },
            ],
          },
          {
            $concatArrays: [
              existingTimeline,
              [{ status: dto.status, timestamp: now }],
            ],
          },
          existingTimeline,
        ],
      };
    }
    if (dto.paymentStatus !== undefined) {
      updates['payment.status'] = dto.paymentStatus;
      if (dto.paymentStatus === PaymentStatus.PAID)
        updates['payment.paidAt'] = {
          $ifNull: ['$payment.paidAt', now],
        };
    }

    const order = await this.connection
      .collection('orders')
      .findOneAndUpdate({ orderNumber }, [{ $set: updates }], {
        returnDocument: 'after',
        projection: PRIVATE_ORDER_FIELDS,
      });
    if (!order) throw new NotFoundException('Order not found');
    return this.normalizeOrderForRead(order);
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

  private canonicalizeItem(item: ManualOrderItemDto) {
    const snapshot = item.variantSnapshot ?? {
      sku: item.variantId ?? item.productId,
      name: item.name,
      price: item.unitPrice,
      attributes: item.attributes ?? {},
      imageUrl: item.imageUrl,
    };
    if (
      typeof snapshot.sku !== 'string' ||
      snapshot.sku.length === 0 ||
      typeof snapshot.name !== 'string' ||
      snapshot.name.length === 0 ||
      typeof snapshot.price !== 'number'
    )
      throw new BadRequestException(
        'Each item requires a complete variantSnapshot',
      );

    return {
      variantSnapshot: {
        sku: snapshot.sku,
        name: snapshot.name,
        price: snapshot.price,
        attributes: snapshot.attributes ?? {},
        ...(snapshot.imageUrl ? { imageUrl: snapshot.imageUrl } : {}),
      },
      quantity: item.quantity,
      subtotal: item.subtotal,
    };
  }

  private validateAppliedDiscount(
    dto: CreateManualOrderDto,
    subtotalPaise: number,
    discountPaise: number,
  ) {
    if (!dto.appliedDiscount) return;
    const { discountType, value } = dto.appliedDiscount;
    const expectedDiscount =
      discountType === DiscountType.PERCENTAGE
        ? Math.round((subtotalPaise * value) / 100)
        : this.toPaise(value);
    if (discountPaise !== expectedDiscount)
      throw new BadRequestException(
        'Pricing discount does not match appliedDiscount',
      );
  }

  private buildPayment(
    payment: ManualOrderPaymentDto,
    grandTotal: number,
    orderNumber: string,
    now: Date,
  ) {
    const grandTotalPaise = this.toPaise(grandTotal);
    let onlineAmountPaise: number;
    let codAmountPaise: number;

    if (payment.method === PaymentMethod.COD) {
      onlineAmountPaise = 0;
      codAmountPaise = grandTotalPaise;
      this.assertOptionalAmount(payment.onlineAmount, onlineAmountPaise);
      this.assertOptionalAmount(payment.codAmount, codAmountPaise);
    } else if (
      payment.method === PaymentMethod.ONLINE ||
      payment.method === PaymentMethod.UPI
    ) {
      onlineAmountPaise = grandTotalPaise;
      codAmountPaise = 0;
      this.assertOptionalAmount(payment.onlineAmount, onlineAmountPaise);
      this.assertOptionalAmount(payment.codAmount, codAmountPaise);
    } else {
      if (payment.onlineAmount === undefined || payment.codAmount === undefined)
        throw new BadRequestException(
          'Partial COD requires onlineAmount and codAmount',
        );
      onlineAmountPaise = this.toPaise(payment.onlineAmount);
      codAmountPaise = this.toPaise(payment.codAmount);
      if (
        onlineAmountPaise <= 0 ||
        codAmountPaise <= 0 ||
        onlineAmountPaise + codAmountPaise !== grandTotalPaise
      )
        throw new BadRequestException(
          'Partial COD amounts must be positive and sum to grandTotal',
        );
    }

    if (
      payment.paidAt !== undefined &&
      payment.status !== PaymentStatus.PAID &&
      payment.status !== PaymentStatus.REFUNDED
    )
      throw new BadRequestException(
        'paidAt is only valid for paid or refunded payments',
      );

    const paidAt =
      payment.paidAt !== undefined
        ? new Date(payment.paidAt)
        : payment.status === PaymentStatus.PAID
          ? now
          : undefined;
    if (paidAt && Number.isNaN(paidAt.getTime()))
      throw new BadRequestException('paidAt must be a valid date');

    return {
      method: payment.method,
      status: payment.status,
      onlineAmount: onlineAmountPaise / 100,
      codAmount: codAmountPaise / 100,
      merchantOrderId: payment.merchantOrderId ?? orderNumber,
      ...(paidAt ? { paidAt } : {}),
      ...(payment.transactionId
        ? { transactionId: payment.transactionId }
        : {}),
    };
  }

  private assertOptionalAmount(value: number | undefined, expected: number) {
    if (value !== undefined && this.toPaise(value) !== expected)
      throw new BadRequestException(
        'Payment amounts do not match method and grandTotal',
      );
  }

  private toPaise(value: number): number {
    if (!Number.isFinite(value) || value < 0)
      throw new BadRequestException('Invalid price');
    const scaled = value * 100;
    const paise = Math.round(scaled);
    if (!Number.isSafeInteger(paise) || Math.abs(scaled - paise) > 1e-7)
      throw new BadRequestException(
        'Prices must use at most two decimal places',
      );
    return paise;
  }

  private generateOrderNumber(now: Date): string {
    const dateParts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const part = (type: Intl.DateTimeFormatPartTypes) =>
      dateParts.find((value) => value.type === type)?.value;
    const date = `${part('year')}${part('month')}${part('day')}`;
    return `ORD-${date}-${randomBytes(6).toString('hex').toUpperCase()}`;
  }

  private hashRandomSecret(): string {
    return createHash('sha256').update(randomBytes(32)).digest('hex');
  }

  private isOrderNumberCollision(error: unknown, orderNumber: string): boolean {
    if (!this.isRecord(error) || error.code !== 11000) return false;
    const keyPattern = this.isRecord(error.keyPattern)
      ? error.keyPattern
      : undefined;
    const keyValue = this.isRecord(error.keyValue) ? error.keyValue : undefined;
    return (
      keyPattern?.orderNumber === 1 ||
      keyValue?.orderNumber === orderNumber ||
      (typeof error.message === 'string' &&
        error.message.includes('orderNumber'))
    );
  }

  private fingerprint(dto: CreateManualOrderDto): string {
    return createHash('sha256')
      .update(JSON.stringify(this.sortValue(dto)))
      .digest('hex');
  }

  private sortValue(value: unknown): unknown {
    if (Array.isArray(value)) return value.map((item) => this.sortValue(item));
    if (this.isRecord(value))
      return Object.fromEntries(
        Object.keys(value)
          .sort()
          .map((key) => [key, this.sortValue(value[key])]),
      );
    return value;
  }

  private normalizeOrderForRead(order: UnknownRecord): UnknownRecord {
    const normalized: UnknownRecord = { ...order };
    if (Array.isArray(order.items))
      normalized.items = order.items.map((value, index) => {
        if (!this.isRecord(value)) return this.sortValue(value);
        if (this.isRecord(value.variantSnapshot))
          return {
            variantSnapshot: { ...value.variantSnapshot },
            quantity: value.quantity,
            subtotal: value.subtotal,
          };
        const sku =
          typeof value.variantId === 'string'
            ? value.variantId
            : (value.productId?.toString() ?? `LEGACY-${index + 1}`);
        const snapshot: UnknownRecord = {
          sku,
          name:
            typeof value.name === 'string' ? value.name : 'Legacy order item',
          price: typeof value.unitPrice === 'number' ? value.unitPrice : 0,
          attributes: this.isRecord(value.attributes) ? value.attributes : {},
        };
        if (typeof value.imageUrl === 'string')
          snapshot.imageUrl = value.imageUrl;
        return {
          variantSnapshot: snapshot,
          quantity: value.quantity,
          subtotal: value.subtotal,
        };
      });

    if (this.isRecord(order.payment)) {
      const payment: UnknownRecord = { ...order.payment };
      const total = this.isRecord(order.pricing)
        ? order.pricing.grandTotal
        : undefined;
      if (typeof total === 'number') {
        if (payment.onlineAmount === undefined) {
          if (
            payment.method === PaymentMethod.ONLINE ||
            payment.method === PaymentMethod.UPI
          )
            payment.onlineAmount = total;
          if (payment.method === PaymentMethod.COD) payment.onlineAmount = 0;
        }
        if (payment.codAmount === undefined) {
          if (payment.method === PaymentMethod.COD) payment.codAmount = total;
          if (
            payment.method === PaymentMethod.ONLINE ||
            payment.method === PaymentMethod.UPI
          )
            payment.codAmount = 0;
        }
      }
      if (payment.merchantOrderId === undefined)
        payment.merchantOrderId = order.orderNumber;
      normalized.payment = payment;
    }
    return normalized;
  }

  private isRecord(value: unknown): value is UnknownRecord {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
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
