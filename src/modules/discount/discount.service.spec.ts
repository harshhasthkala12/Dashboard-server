import {
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { Connection, mongo } from 'mongoose';
import { DiscountService } from './discount.service';
import { CreateDiscountDto } from './dto/create-discount.dto';
import {
  DiscountQueryDto,
  DiscountSortBy,
  SortOrder,
} from './dto/discount-query.dto';
import {
  DiscountMode,
  DiscountStatus,
  DiscountType,
} from './enums/discount.enum';

const now = new Date('2026-09-08T12:00:00.000Z');
const document = () => ({
  _id: new mongo.ObjectId('507f1f77bcf86cd799439011'),
  discountId: 'DISC-0001',
  title: 'Diwali Offer',
  discountMode: DiscountMode.FLAT,
  discountType: DiscountType.AMOUNT,
  value: 200,
  startAt: new Date('2026-09-08T11:00:00Z'),
  endAt: new Date('2026-09-08T13:00:00Z'),
  status: DiscountStatus.SCHEDULED,
  createdAt: now,
  updatedAt: now,
});
const createDto = () =>
  plainToInstance(CreateDiscountDto, {
    title: 'Diwali Offer',
    discountMode: DiscountMode.FLAT,
    discountType: DiscountType.AMOUNT,
    value: 200,
    startAt: '2026-09-08T11:00:00Z',
    endAt: '2026-09-08T13:00:00Z',
  });

describe('DiscountService', () => {
  const createIndex = jest.fn();
  const findOne = jest.fn();
  const insertOne = jest.fn();
  const findOneAndUpdate = jest.fn();
  const findOneAndDelete = jest.fn();
  const toArray = jest.fn();
  const limit = jest.fn();
  const skip = jest.fn();
  const sort = jest.fn();
  const find = jest.fn();
  const countDocuments = jest.fn();
  const collection = {
    createIndex,
    findOne,
    insertOne,
    findOneAndUpdate,
    findOneAndDelete,
    find,
    countDocuments,
  };
  const service = new DiscountService({
    collection: () => collection,
  } as unknown as Connection);

  beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers().setSystemTime(now);
    find.mockReturnValue({ sort });
    sort.mockReturnValue({ skip });
    skip.mockReturnValue({ limit });
    limit.mockReturnValue({ toArray });
    toArray.mockResolvedValue([document()]);
    countDocuments.mockResolvedValue(1);
    insertOne.mockResolvedValue({ insertedId: document()._id });
  });
  afterEach(() => jest.useRealTimers());

  it('creates all indexes at initialization, not on requests', async () => {
    await service.onModuleInit();
    expect(createIndex.mock.calls).toEqual([
      [{ discountId: 1 }, { unique: true }],
      [{ status: 1 }],
      [{ startAt: 1 }],
      [{ endAt: 1 }],
    ]);
    findOne.mockResolvedValue(null);
    await service.create(createDto());
    await service.findAll(new DiscountQueryDto());
    expect(createIndex).toHaveBeenCalledTimes(4);
  });

  it('creates the specified document with dates and a generated ID', async () => {
    findOne.mockResolvedValue(null);
    await expect(service.create(createDto())).resolves.toEqual({
      ...document(),
      status: DiscountStatus.ACTIVE,
    });
    expect(insertOne).toHaveBeenCalledWith({
      ...document(),
      _id: undefined,
      status: DiscountStatus.ACTIVE,
    });
  });

  it('retries ID collisions and supports sequences longer than four digits', async () => {
    findOne
      .mockResolvedValueOnce({ discountId: 'DISC-9999' })
      .mockResolvedValueOnce({ discountId: 'DISC-10000' });
    insertOne.mockRejectedValueOnce({ code: 11000 });
    await expect(service.create(createDto())).resolves.toMatchObject({
      discountId: 'DISC-10001',
    });
    expect(insertOne).toHaveBeenCalledTimes(2);
    expect(findOne).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({
        collation: { locale: 'en', numericOrdering: true },
      }),
    );
  });

  it('bounds retries and propagates unrelated database errors', async () => {
    findOne.mockResolvedValue(null);
    insertOne.mockRejectedValue({ code: 11000 });
    await expect(service.create(createDto())).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(insertOne).toHaveBeenCalledTimes(10);
    insertOne.mockRejectedValue(new Error('Database unavailable'));
    await expect(service.create(createDto())).rejects.toThrow(
      'Database unavailable',
    );
  });

  it.each([
    ['2026-09-08T10:00:00Z', DiscountStatus.SCHEDULED],
    ['2026-09-08T11:00:00Z', DiscountStatus.ACTIVE],
    ['2026-09-08T12:00:00Z', DiscountStatus.ACTIVE],
    ['2026-09-08T13:00:00Z', DiscountStatus.ACTIVE],
    ['2026-09-08T13:00:00.001Z', DiscountStatus.EXPIRED],
  ])(
    'calculates status at %s despite stale stored status',
    async (time, status) => {
      jest.setSystemTime(new Date(time));
      findOne.mockResolvedValue(document());
      await expect(service.findOne('DISC-0001')).resolves.toMatchObject({
        status,
      });
      await expect(
        service.findAll(new DiscountQueryDto()),
      ).resolves.toMatchObject({
        discounts: [expect.objectContaining({ status })],
      });
    },
  );

  it('preserves STOPPED before, during and after the period', async () => {
    findOne.mockResolvedValue({
      ...document(),
      status: DiscountStatus.STOPPED,
    });
    for (const time of ['2026-09-01', '2026-09-08T12:00:00Z', '2026-10-01']) {
      jest.setSystemTime(new Date(time));
      await expect(service.findOne('DISC-0001')).resolves.toMatchObject({
        status: DiscountStatus.STOPPED,
      });
    }
  });

  it.each([
    [
      DiscountStatus.ACTIVE,
      {
        status: { $ne: DiscountStatus.STOPPED },
        startAt: { $lte: now },
        endAt: { $gte: now },
      },
    ],
    [
      DiscountStatus.SCHEDULED,
      { status: { $ne: DiscountStatus.STOPPED }, startAt: { $gt: now } },
    ],
    [
      DiscountStatus.EXPIRED,
      {
        status: { $ne: DiscountStatus.STOPPED },
        startAt: { $lte: now },
        endAt: { $lt: now },
      },
    ],
    [DiscountStatus.STOPPED, { status: DiscountStatus.STOPPED }],
  ])(
    'filters effective %s status before pagination and counting',
    async (status, filter) => {
      await service.findAll(Object.assign(new DiscountQueryDto(), { status }));
      expect(find).toHaveBeenCalledWith(filter);
      expect(countDocuments).toHaveBeenCalledWith(filter);
    },
  );

  it('escapes title search and applies pagination and start-date sorting', async () => {
    countDocuments.mockResolvedValue(21);
    const result = await service.findAll(
      Object.assign(new DiscountQueryDto(), {
        search: ' Sale.+ ',
        page: 2,
        limit: 10,
        sortBy: DiscountSortBy.START_AT,
        sortOrder: SortOrder.ASC,
      }),
    );
    expect(find).toHaveBeenCalledWith({ title: /Sale\.\+/i });
    expect(sort).toHaveBeenCalledWith({ startAt: 1, _id: 1 });
    expect(skip).toHaveBeenCalledWith(10);
    expect(limit).toHaveBeenCalledWith(10);
    expect(result.pagination).toEqual({
      page: 2,
      limit: 10,
      total: 21,
      totalPages: 3,
    });
  });

  it('rejects invalid creation before insertion', async () => {
    for (const changes of [
      { value: 0 },
      { discountType: DiscountType.PERCENTAGE, value: 101 },
      { endAt: '2026-09-01T00:00:00Z' },
    ]) {
      await expect(
        service.create(Object.assign(createDto(), changes)),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(insertOne).not.toHaveBeenCalled();
  });

  it('validates partial updates against existing type and dates', async () => {
    findOne.mockResolvedValue(document());
    for (const changes of [
      { discountType: DiscountType.PERCENTAGE },
      { endAt: '2026-09-08T10:00:00Z' },
      { startAt: '2026-09-08T14:00:00Z' },
      {},
    ]) {
      await expect(service.update('DISC-0001', changes)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    }
    findOne.mockResolvedValue({
      ...document(),
      discountType: DiscountType.PERCENTAGE,
      value: 20,
    });
    await expect(
      service.update('DISC-0001', { value: 101 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('updates only editable fields and preserves a manual stop', async () => {
    findOne.mockResolvedValue(document());
    findOneAndUpdate.mockResolvedValue({
      ...document(),
      title: 'New offer',
      status: DiscountStatus.STOPPED,
    });
    await expect(
      service.update('DISC-0001', { title: 'New offer' }),
    ).resolves.toMatchObject({
      title: 'New offer',
      status: DiscountStatus.STOPPED,
    });
    expect(findOneAndUpdate).toHaveBeenCalledWith(
      {
        _id: document()._id,
        discountType: DiscountType.AMOUNT,
        value: 200,
        startAt: document().startAt,
        endAt: document().endAt,
      },
      { $set: { title: 'New offer', updatedAt: now } },
      { returnDocument: 'after' },
    );
  });

  it('revalidates after a concurrent edit', async () => {
    findOne.mockResolvedValueOnce(document()).mockResolvedValueOnce({
      ...document(),
      discountType: DiscountType.PERCENTAGE,
      value: 20,
    });
    findOneAndUpdate.mockResolvedValue(null);
    await expect(
      service.update('DISC-0001', { value: 500 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(findOneAndUpdate).toHaveBeenCalledTimes(1);
  });

  it('stops an offer immediately and resumes using its dates atomically', async () => {
    findOneAndUpdate.mockResolvedValueOnce({
      ...document(),
      status: DiscountStatus.STOPPED,
    });
    await expect(service.stop('DISC-0001')).resolves.toMatchObject({
      status: DiscountStatus.STOPPED,
    });
    expect(findOneAndUpdate).toHaveBeenLastCalledWith(
      { discountId: 'DISC-0001' },
      { $set: { status: DiscountStatus.STOPPED, updatedAt: now } },
      { returnDocument: 'after' },
    );
    findOneAndUpdate.mockResolvedValueOnce({
      ...document(),
      status: DiscountStatus.ACTIVE,
    });
    await expect(service.resume('DISC-0001')).resolves.toMatchObject({
      status: DiscountStatus.ACTIVE,
    });
    expect(findOneAndUpdate).toHaveBeenLastCalledWith(
      { discountId: 'DISC-0001' },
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
    );
  });

  it('deletes by discountId and returns 404 for absent discounts', async () => {
    findOneAndDelete.mockResolvedValueOnce(document());
    await expect(service.remove('DISC-0001')).resolves.toEqual({
      deleted: true,
      discountId: 'DISC-0001',
    });
    expect(findOneAndDelete).toHaveBeenCalledWith({ discountId: 'DISC-0001' });
    findOne.mockResolvedValue(null);
    findOneAndUpdate.mockResolvedValue(null);
    findOneAndDelete.mockResolvedValue(null);
    for (const action of [
      () => service.findOne('missing'),
      () => service.update('missing', { title: 'New title' }),
      () => service.stop('missing'),
      () => service.resume('missing'),
      () => service.remove('missing'),
    ]) {
      await expect(action()).rejects.toBeInstanceOf(NotFoundException);
    }
  });
});
