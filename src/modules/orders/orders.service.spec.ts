import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Connection } from 'mongoose';
import {
  AdminOrderQueryDto,
  OrderSortBy,
  SortOrder,
} from './dto/admin-order-query.dto';
import { OrderStatus, PaymentMethod, PaymentStatus } from './enums/order.enum';
import { OrdersService } from './orders.service';

describe('OrdersService', () => {
  const toArray = jest.fn();
  const limit = jest.fn(() => ({ toArray }));
  const skip = jest.fn(() => ({ limit }));
  const sort = jest.fn(() => ({ skip }));
  const find = jest.fn(() => ({ sort }));
  const countDocuments = jest.fn();
  const findOne = jest.fn();
  const findOneAndUpdate = jest.fn();
  const findOneAndDelete = jest.fn();
  const deleteMany = jest.fn();
  const collection = {
    find,
    countDocuments,
    findOne,
    findOneAndUpdate,
    findOneAndDelete,
    deleteMany,
  };
  const connection = {
    collection: jest.fn(() => collection),
  } as unknown as Connection;
  const service = new OrdersService(connection);

  beforeEach(() => {
    jest.clearAllMocks();
    toArray.mockResolvedValue([{ orderNumber: 'ORD-1' }]);
    countDocuments.mockResolvedValue(21);
  });

  it('applies pagination and default sorting', async () => {
    const result = await service.findAll(new AdminOrderQueryDto());

    expect(sort).toHaveBeenCalledWith({ createdAt: -1 });
    expect(skip).toHaveBeenCalledWith(0);
    expect(limit).toHaveBeenCalledWith(20);
    expect(result.pagination).toEqual({
      page: 1,
      limit: 20,
      total: 21,
      totalPages: 2,
    });
  });

  it('uses inclusive selected dates and supports total sorting', async () => {
    const query = Object.assign(new AdminOrderQueryDto(), {
      page: 2,
      limit: 10,
      from: '2026-08-01',
      to: '2026-08-16',
      sortBy: OrderSortBy.GRAND_TOTAL,
      sortOrder: SortOrder.ASC,
    });

    await service.findAll(query);

    expect(find).toHaveBeenCalledWith(
      {
        createdAt: {
          $gte: new Date('2026-08-01T00:00:00.000Z'),
          $lt: new Date('2026-08-17T00:00:00.000Z'),
        },
      },
      expect.any(Object),
    );
    expect(sort).toHaveBeenCalledWith({ 'pricing.grandTotal': 1 });
    expect(skip).toHaveBeenCalledWith(10);
  });

  it('uses half-open UTC month boundaries', async () => {
    await service.findAll(
      Object.assign(new AdminOrderQueryDto(), { month: '2026-08' }),
    );
    expect(find).toHaveBeenCalledWith(
      {
        createdAt: {
          $gte: new Date('2026-08-01T00:00:00.000Z'),
          $lt: new Date('2026-09-01T00:00:00.000Z'),
        },
      },
      expect.any(Object),
    );
  });

  it.each(Object.values(OrderStatus))(
    'filters order status %s',
    async (status) => {
      await service.findAll(
        Object.assign(new AdminOrderQueryDto(), { status }),
      );
      expect(find).toHaveBeenCalledWith({ status }, expect.any(Object));
    },
  );

  it.each(Object.values(PaymentMethod))(
    'filters payment method %s',
    async (paymentMethod) => {
      await service.findAll(
        Object.assign(new AdminOrderQueryDto(), { paymentMethod }),
      );
      expect(find).toHaveBeenCalledWith(
        { 'payment.method': paymentMethod },
        expect.any(Object),
      );
    },
  );

  it.each(Object.values(PaymentStatus))(
    'filters payment status %s',
    async (paymentStatus) => {
      await service.findAll(
        Object.assign(new AdminOrderQueryDto(), { paymentStatus }),
      );
      expect(find).toHaveBeenCalledWith(
        { 'payment.status': paymentStatus },
        expect.any(Object),
      );
    },
  );

  it('filters price and only searches approved fields', async () => {
    await service.findAll(
      Object.assign(new AdminOrderQueryDto(), {
        minPrice: 500,
        maxPrice: 5000,
        search: 'Jane.+',
      }),
    );
    const filter = find.mock.calls[0][0] as Record<string, unknown>;
    expect(filter['pricing.grandTotal']).toEqual({ $gte: 500, $lte: 5000 });
    expect(filter.$or).toHaveLength(4);
    expect(JSON.stringify(filter)).not.toMatch(/product|category/i);
  });

  it('rejects conflicting or inverted ranges', async () => {
    await expect(
      service.findAll(
        Object.assign(new AdminOrderQueryDto(), {
          month: '2026-08',
          from: '2026-08-01',
        }),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.findAll(
        Object.assign(new AdminOrderQueryDto(), {
          minPrice: 10,
          maxPrice: 5,
        }),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('returns detail without private hashes and returns 404 when absent', async () => {
    findOne.mockResolvedValueOnce({ orderNumber: 'ORD-1' });
    await expect(service.findOne('ORD-1')).resolves.toEqual({
      orderNumber: 'ORD-1',
    });
    expect(findOne).toHaveBeenCalledWith(
      { orderNumber: 'ORD-1' },
      {
        projection: {
          accessTokenHash: 0,
          idempotencyKeyHash: 0,
          requestFingerprint: 0,
        },
      },
    );
    findOne.mockResolvedValueOnce(null);
    await expect(service.findOne('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('normalizes legacy items and payment amounts on reads', async () => {
    findOne.mockResolvedValueOnce({
      orderNumber: 'HHK-20260908-0001',
      items: [
        {
          productId: '507f1f77bcf86cd799439011',
          variantId: 'LEGACY-SKU',
          name: 'Legacy Vase',
          unitPrice: 100,
          quantity: 2,
          subtotal: 200,
          attributes: { size: 'M' },
        },
      ],
      pricing: { grandTotal: 200 },
      payment: { method: PaymentMethod.COD, status: PaymentStatus.PENDING },
    });
    await expect(service.findOne('HHK-20260908-0001')).resolves.toMatchObject({
      items: [
        {
          variantSnapshot: {
            sku: 'LEGACY-SKU',
            name: 'Legacy Vase',
            price: 100,
            attributes: { size: 'M' },
          },
          quantity: 2,
          subtotal: 200,
        },
      ],
      payment: {
        onlineAmount: 0,
        codAmount: 200,
        merchantOrderId: 'HHK-20260908-0001',
      },
    });
  });

  it('counts orders without fetching them', async () => {
    countDocuments.mockResolvedValueOnce(150);
    await expect(service.count()).resolves.toEqual({ count: 150 });
    expect(countDocuments).toHaveBeenCalledWith();
    expect(find).not.toHaveBeenCalled();
  });

  it('atomically updates status, timeline, and updatedAt', async () => {
    findOneAndUpdate.mockResolvedValueOnce({ orderNumber: 'ORD-1' });
    await service.updateStatus('ORD-1', { status: OrderStatus.CONFIRMED });
    const call: unknown = findOneAndUpdate.mock.calls[0];
    const [filter, pipeline, options] = call as [
      Record<string, unknown>,
      Array<{ $set: Record<string, unknown> }>,
      Record<string, unknown>,
    ];
    expect(filter).toEqual({ orderNumber: 'ORD-1' });
    expect(pipeline[0].$set.status).toBe(OrderStatus.CONFIRMED);
    expect(pipeline[0].$set.updatedAt).toBeInstanceOf(Date);
    expect(pipeline[0].$set.timeline).toHaveProperty('$cond');
    expect(options).toEqual({
      returnDocument: 'after',
      projection: {
        accessTokenHash: 0,
        idempotencyKeyHash: 0,
        requestFingerprint: 0,
      },
    });
  });

  it('does not touch timeline for payment-only updates and preserves paidAt', async () => {
    findOneAndUpdate.mockResolvedValueOnce({ orderNumber: 'ORD-1' });
    await service.updateStatus('ORD-1', {
      paymentStatus: PaymentStatus.PAID,
    });
    const call: unknown = findOneAndUpdate.mock.calls[0];
    const pipeline = (call as [unknown, unknown])[1] as Array<{
      $set: Record<string, unknown>;
    }>;
    expect(pipeline[0].$set['payment.status']).toBe(PaymentStatus.PAID);
    expect(pipeline[0].$set.updatedAt).toBeInstanceOf(Date);
    expect(pipeline[0].$set['payment.paidAt']).toEqual({
      $ifNull: ['$payment.paidAt', pipeline[0].$set.updatedAt],
    });
    expect(pipeline[0].$set).not.toHaveProperty('timeline');
    expect(pipeline[0].$set).not.toHaveProperty('payment.transactionId');
  });

  it('preserves payment metadata when marking a payment refunded', async () => {
    findOneAndUpdate.mockResolvedValueOnce({ orderNumber: 'ORD-1' });
    await service.updateStatus('ORD-1', {
      paymentStatus: PaymentStatus.REFUNDED,
    });
    const call: unknown = findOneAndUpdate.mock.calls[0];
    const pipeline = (call as [unknown, unknown])[1] as Array<{
      $set: Record<string, unknown>;
    }>;
    expect(pipeline[0].$set['payment.status']).toBe(PaymentStatus.REFUNDED);
    expect(pipeline[0].$set.updatedAt).toBeInstanceOf(Date);
    expect(pipeline[0].$set).not.toHaveProperty('payment.paidAt');
    expect(pipeline[0].$set).not.toHaveProperty('payment.transactionId');
  });

  it('rejects an empty status update', async () => {
    await expect(service.updateStatus('ORD-1', {})).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('deletes one order by orderNumber and returns 404 when absent', async () => {
    findOneAndDelete.mockResolvedValueOnce({ orderNumber: 'TEMP-1' });
    await expect(service.remove('TEMP-1')).resolves.toEqual({
      deleted: true,
      orderNumber: 'TEMP-1',
    });
    expect(findOneAndDelete).toHaveBeenCalledWith({ orderNumber: 'TEMP-1' });

    findOneAndDelete.mockResolvedValueOnce(null);
    await expect(service.remove('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('bulk deletes by exact customer name and permits zero matches', async () => {
    deleteMany.mockResolvedValueOnce({ deletedCount: 0 });
    await expect(service.removeByCustomer('John Doe')).resolves.toEqual({
      deletedCount: 0,
    });
    expect(deleteMany).toHaveBeenCalledWith({
      'customer.customerName': 'John Doe',
    });
  });
});
