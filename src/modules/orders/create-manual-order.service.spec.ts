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
        variantSnapshot: {
          sku: 'HHK-VASE-01',
          name: 'Vase',
          price: 0.1,
          attributes: { color: 'Blue' },
        },
        quantity: 3,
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
    createIndex.mockResolvedValue('index');
    insertOne.mockResolvedValue({ insertedId: 'id' });
    findOne.mockResolvedValue({ orderNumber: 'created' });
  });

  afterEach(() => jest.useRealTimers());

  it('creates the required indexes during module initialization', async () => {
    await service.onModuleInit();
    expect(createIndex).toHaveBeenCalledTimes(7);
    expect(createIndex).toHaveBeenCalledWith(
      { orderNumber: 1 },
      { unique: true },
    );
    expect(createIndex).toHaveBeenCalledWith({ createdAt: -1 });
    expect(createIndex).toHaveBeenCalledWith({ status: 1, createdAt: -1 });
  });

  it('inserts only canonical snapshots and projects private hashes out', async () => {
    await expect(service.createManualOrder(createDto())).resolves.toEqual({
      orderNumber: 'created',
    });
    const order = insertOne.mock.calls[0][0];
    expect(String(order.orderNumber)).toMatch(/^ORD-20260908-[A-F0-9]{12}$/);
    expect(order).toMatchObject({
      customer: createDto().customer,
      items: [
        {
          variantSnapshot: {
            sku: 'HHK-VASE-01',
            name: 'Vase',
            price: 0.1,
            attributes: { color: 'Blue' },
          },
          quantity: 3,
          subtotal: 0.3,
        },
      ],
      pricing: {
        currency: 'INR',
        subtotal: 0.3,
        discount: 0,
        shippingFee: 0,
        grandTotal: 0.3,
      },
      payment: {
        method: 'cod',
        status: 'pending',
        onlineAmount: 0,
        codAmount: 0.3,
        merchantOrderId: order.orderNumber,
      },
      timeline: [{ status: 'pending', timestamp: new Date() }],
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    expect(order).not.toHaveProperty('metadata');
    expect(JSON.stringify(order.items)).not.toMatch(
      /productId|variantId|slug|unitPrice/,
    );
    for (const field of [
      'accessTokenHash',
      'idempotencyKeyHash',
      'requestFingerprint',
    ]) {
      expect(order[field]).toMatch(/^[a-f0-9]{64}$/);
    }
    expect(
      new Set([order.accessTokenHash, order.idempotencyKeyHash]).size,
    ).toBe(2);
    expect(findOne).toHaveBeenCalledWith(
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

  it('accepts legacy item input but stores only a variant snapshot', async () => {
    const dto = createDto();
    dto.items = [
      {
        productId: '507f1f77bcf86cd799439011',
        variantId: 'LEGACY-SKU',
        name: 'Legacy Vase',
        unitPrice: 10,
        quantity: 2,
        subtotal: 20,
        attributes: { size: 'M' },
      },
    ];
    dto.pricing.subtotal = 20;
    dto.pricing.grandTotal = 20;
    await service.createManualOrder(dto);
    expect(insertOne.mock.calls[0][0].items).toEqual([
      {
        variantSnapshot: {
          sku: 'LEGACY-SKU',
          name: 'Legacy Vase',
          price: 10,
          attributes: { size: 'M' },
        },
        quantity: 2,
        subtotal: 20,
      },
    ]);
  });

  it('uses the supplied order status and sets paidAt for paid payments', async () => {
    const dto = createDto();
    dto.status = 'confirmed' as CreateManualOrderDto['status'];
    dto.payment.method = 'online' as CreateManualOrderDto['payment']['method'];
    dto.payment.status = 'paid' as CreateManualOrderDto['payment']['status'];
    await service.createManualOrder(dto);
    expect(insertOne.mock.calls[0][0]).toMatchObject({
      timeline: [{ status: 'confirmed', timestamp: new Date() }],
      payment: {
        onlineAmount: 0.3,
        codAmount: 0,
        paidAt: new Date(),
      },
    });
  });

  it('validates partial COD and applied discount calculations', async () => {
    const dto = createDto();
    dto.payment.method =
      'partial_cod' as CreateManualOrderDto['payment']['method'];
    dto.payment.onlineAmount = 0.1;
    dto.payment.codAmount = 0.2;
    await expect(service.createManualOrder(dto)).resolves.toBeDefined();

    dto.payment.codAmount = 0.1;
    await expect(service.createManualOrder(dto)).rejects.toBeInstanceOf(
      BadRequestException,
    );

    const discounted = createDto();
    discounted.pricing.discount = 0.03;
    discounted.pricing.grandTotal = 0.27;
    discounted.appliedDiscount = {
      discountId: 'DISC-0001',
      title: 'Ten percent',
      discountMode: 'FLAT' as never,
      discountType: 'PERCENTAGE' as never,
      value: 10,
    };
    await expect(service.createManualOrder(discounted)).resolves.toBeDefined();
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
    },
  );

  it('retries duplicate keys with fresh random order numbers and secrets', async () => {
    insertOne
      .mockRejectedValueOnce({ code: 11000, keyPattern: { orderNumber: 1 } })
      .mockResolvedValueOnce({ insertedId: 'id' });
    await service.createManualOrder(createDto());
    expect(insertOne).toHaveBeenCalledTimes(2);
    const first = insertOne.mock.calls[0][0];
    const second = insertOne.mock.calls[1][0];
    expect(second.orderNumber).toMatch(/^ORD-20260908-[A-F0-9]{12}$/);
    expect(second.orderNumber).not.toBe(first.orderNumber);
    expect(second.idempotencyKeyHash).not.toBe(first.idempotencyKeyHash);
    expect(second.requestFingerprint).toBe(first.requestFingerprint);
  });

  it('bounds collision retries and propagates other database errors', async () => {
    insertOne.mockRejectedValue({
      code: 11000,
      keyPattern: { orderNumber: 1 },
    });
    await expect(service.createManualOrder(createDto())).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(insertOne).toHaveBeenCalledTimes(10);
    insertOne.mockRejectedValue(new Error('Database unavailable'));
    await expect(service.createManualOrder(createDto())).rejects.toThrow(
      'Database unavailable',
    );

    insertOne.mockRejectedValue({
      code: 11000,
      keyPattern: { idempotencyKeyHash: 1 },
    });
    await expect(service.createManualOrder(createDto())).rejects.toEqual({
      code: 11000,
      keyPattern: { idempotencyKeyHash: 1 },
    });
  });
});
