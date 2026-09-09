import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { Connection } from 'mongoose';
import { CreateManualOrderDto } from './dto/create-manual-order.dto';
import { OrdersService } from './orders.service';

const createDto = () =>
  plainToInstance(CreateManualOrderDto, {
    customer: { customerName: 'Jane Doe', guestPhone: '9876543210' },
    items: [
      {
        productId: '507f1f77bcf86cd799439011',
        name: 'Vase',
        quantity: 3,
        unitPrice: 0.1,
        subtotal: 0.3,
      },
    ],
    pricing: { subtotal: 0.3, grandTotal: 0.3 },
    shipping: {
      fullName: 'Jane',
      phone: '9876543210',
      addressLine1: 'Main Road',
      city: 'Jaipur',
      state: 'Rajasthan',
      postalCode: '302001',
      country: 'India',
    },
    billing: {
      fullName: 'Jane',
      phone: '9876543210',
      addressLine1: 'Main Road',
      city: 'Jaipur',
      state: 'Rajasthan',
      postalCode: '302001',
      country: 'India',
    },
    payment: { method: 'cod', status: 'pending' },
  });

describe('OrdersService manual creation', () => {
  const createIndex = jest.fn();
  const findOne = jest.fn();
  const insertOne = jest.fn<
    Promise<{ insertedId: string }>,
    [Record<string, unknown>]
  >();
  const collection = { createIndex, findOne, insertOne };
  const service = new OrdersService({
    collection: () => collection,
  } as unknown as Connection);

  beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers().setSystemTime(new Date('2026-09-08T12:00:00Z'));
    createIndex.mockResolvedValue('orderNumber_1');
    insertOne.mockResolvedValue({ insertedId: 'id' });
  });

  afterEach(() => jest.useRealTimers());

  it('inserts the offline schema, increments the number and projects private hashes out', async () => {
    const response = { orderNumber: 'HHK-20260908-0007' };
    findOne
      .mockResolvedValueOnce({ orderNumber: 'HHK-20260908-0006' })
      .mockResolvedValueOnce(response);
    await expect(service.createManualOrder(createDto())).resolves.toEqual(
      response,
    );
    const order = insertOne.mock.calls[0][0];
    expect(order).toMatchObject({
      ...createDto(),
      orderNumber: response.orderNumber,
      metadata: { source: 'offline', createdBy: 'admin' },
      timeline: [{ status: 'pending', timestamp: new Date() }],
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    for (const field of [
      'accessTokenHash',
      'idempotencyKeyHash',
      'requestFingerprint',
    ]) {
      expect(order[field]).toMatch(/^[a-f0-9]{64}$/);
    }
    expect(
      new Set([
        order.accessTokenHash,
        order.idempotencyKeyHash,
        order.requestFingerprint,
      ]).size,
    ).toBe(3);
    expect(createIndex).toHaveBeenCalledWith(
      { orderNumber: 1 },
      { unique: true },
    );
    expect(findOne).toHaveBeenLastCalledWith(
      { _id: 'id' },
      {
        projection: {
          accessTokenHash: 0,
          idempotencyKeyHash: 0,
          requestFingerprint: 0,
        },
      },
    );
  });

  it('starts the daily sequence at one and uses the supplied status', async () => {
    findOne.mockResolvedValueOnce(null).mockResolvedValueOnce({});
    const dto = createDto();
    dto.status = 'confirmed' as CreateManualOrderDto['status'];
    await service.createManualOrder(dto);
    expect(findOne).toHaveBeenNthCalledWith(
      1,
      { orderNumber: { $regex: '^HHK-20260908-[0-9]{4}$' } },
      expect.any(Object),
    );
    expect(insertOne.mock.calls[0][0]).toMatchObject({
      orderNumber: 'HHK-20260908-0001',
      timeline: [{ status: 'confirmed', timestamp: new Date() }],
    });
  });

  it.each(['item', 'subtotal', 'grandTotal'])(
    'rejects %s mismatch before database writes',
    async (field) => {
      const dto = createDto();
      if (field === 'item') dto.items[0].subtotal = 1;
      if (field === 'subtotal') dto.pricing.subtotal = 1;
      if (field === 'grandTotal') dto.pricing.grandTotal = 1;
      await expect(service.createManualOrder(dto)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(insertOne).not.toHaveBeenCalled();
      expect(createIndex).not.toHaveBeenCalled();
    },
  );

  it('retries collisions with fresh hashes and the latest sequence', async () => {
    findOne
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ orderNumber: 'HHK-20260908-0001' })
      .mockResolvedValueOnce({});
    insertOne.mockRejectedValueOnce({ code: 11000 });
    await service.createManualOrder(createDto());
    expect(insertOne).toHaveBeenCalledTimes(2);
    expect(insertOne.mock.calls[1][0].orderNumber).toBe('HHK-20260908-0002');
    expect(insertOne.mock.calls[1][0].idempotencyKeyHash).not.toBe(
      insertOne.mock.calls[0][0].idempotencyKeyHash,
    );
  });

  it('bounds collision retries and propagates other database errors', async () => {
    findOne.mockResolvedValue(null);
    insertOne.mockRejectedValue({ code: 11000 });
    await expect(service.createManualOrder(createDto())).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(insertOne).toHaveBeenCalledTimes(10);
    insertOne.mockRejectedValue(new Error('Database unavailable'));
    await expect(service.createManualOrder(createDto())).rejects.toThrow(
      'Database unavailable',
    );
  });
});
