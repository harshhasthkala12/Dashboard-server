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

  it('counts orders without fetching them', async () => {
    countDocuments.mockResolvedValueOnce(150);
    await expect(service.count()).resolves.toEqual({ count: 150 });
    expect(countDocuments).toHaveBeenCalledWith();
    expect(find).not.toHaveBeenCalled();
  });

  it.each([
    [{ status: OrderStatus.CONFIRMED }, { status: OrderStatus.CONFIRMED }],
    [
      { paymentStatus: PaymentStatus.PAID },
      { 'payment.status': PaymentStatus.PAID },
    ],
    [
      { status: OrderStatus.SHIPPED, paymentStatus: PaymentStatus.PAID },
      { status: OrderStatus.SHIPPED, 'payment.status': PaymentStatus.PAID },
    ],
  ])('updates only supplied status fields', async (dto, expectedUpdates) => {
    findOneAndUpdate.mockResolvedValueOnce({ orderNumber: 'ORD-1' });
    await service.updateStatus('ORD-1', dto);
    expect(findOneAndUpdate).toHaveBeenCalledWith(
      { orderNumber: 'ORD-1' },
      { $set: expectedUpdates },
      expect.objectContaining({ returnDocument: 'after' }),
    );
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
