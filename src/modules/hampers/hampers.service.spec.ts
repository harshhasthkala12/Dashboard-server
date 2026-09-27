import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { Types } from 'mongoose';
import { CreateHamperDto } from './dto/create-hamper.dto';
import {
  HamperQueryDto,
  HamperSortBy,
  HamperSortOrder,
} from './dto/hamper-query.dto';
import { HampersService } from './hampers.service';
import {
  HAMPER_MAX_IMAGES,
  HAMPER_MAX_TAGS,
  HAMPER_STATUS,
} from './schemas/hamper.schema';

function queryResult<T>(result: T) {
  const query = {
    sort: jest.fn(),
    skip: jest.fn(),
    limit: jest.fn(),
    populate: jest.fn(),
    lean: jest.fn(),
    exec: jest.fn().mockResolvedValue(result),
  };
  query.sort.mockReturnValue(query);
  query.skip.mockReturnValue(query);
  query.limit.mockReturnValue(query);
  query.populate.mockReturnValue(query);
  query.lean.mockReturnValue(query);
  return query;
}

describe('HampersService', () => {
  const hamperId = new Types.ObjectId();
  const productId = new Types.ObjectId();
  const secondProductId = new Types.ObjectId();
  const hamper = {
    _id: hamperId,
    hamperId: 'HmP123xyz0',
    name: 'Celebration Hamper',
    slug: 'celebration-hamper',
    products: [
      {
        product: productId,
        quantity: 1,
        customization: { text: true, images: false, spotifyLink: false },
      },
    ],
    pricing: 2499,
  };

  const find = jest.fn<(filter: unknown) => unknown>();
  const productCountDocuments = jest.fn<(filter: unknown) => unknown>();
  const hamperModel = {
    find,
    countDocuments: jest.fn(),
    findById: jest.fn(),
    create: jest.fn(),
    findByIdAndUpdate: jest.fn(),
    findByIdAndDelete: jest.fn(),
  };
  const productModel = {
    countDocuments: productCountDocuments,
  };
  const service = new HampersService(
    hamperModel as never,
    productModel as never,
  );

  beforeEach(() => jest.clearAllMocks());

  it('creates a hamper after confirming every referenced product exists', async () => {
    let capturedProductFilter: unknown;
    productModel.countDocuments.mockImplementationOnce((filter) => {
      capturedProductFilter = filter;
      return queryResult(1);
    });
    hamperModel.create.mockResolvedValueOnce(hamper);
    const dto = {
      name: hamper.name,
      slug: hamper.slug,
      products: [
        {
          product: productId.toString(),
          quantity: 1,
          customization: {
            text: true,
            images: false,
            spotifyLink: false,
          },
        },
      ],
      pricing: hamper.pricing,
    };

    await expect(service.create(dto)).resolves.toBe(hamper);
    const productFilter = capturedProductFilter as {
      _id: { $in: Types.ObjectId[] };
    };
    expect(productFilter._id.$in.map(String)).toEqual([productId.toString()]);
    expect(hamperModel.create).toHaveBeenCalledWith(dto);
  });

  it('rejects a duplicate slug reported by the unique index', async () => {
    productModel.countDocuments.mockReturnValueOnce(queryResult(1));
    hamperModel.create.mockRejectedValueOnce({ code: 11000 });

    await expect(
      service.create({
        name: hamper.name,
        slug: hamper.slug,
        products: [{ product: productId.toString(), quantity: 1 }],
        pricing: hamper.pricing,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects missing products before writing the hamper', async () => {
    productModel.countDocuments.mockReturnValueOnce(queryResult(1));

    await expect(
      service.create({
        name: hamper.name,
        slug: hamper.slug,
        products: [
          { product: productId.toString(), quantity: 1 },
          { product: secondProductId.toString(), quantity: 1 },
        ],
        pricing: hamper.pricing,
      }),
    ).rejects.toThrow('One or more products were not found');
    expect(hamperModel.create).not.toHaveBeenCalled();
  });

  it('partially updates a hamper and validates newly supplied products', async () => {
    productModel.countDocuments.mockReturnValueOnce(queryResult(1));
    const updateQuery = queryResult({ ...hamper, pricing: 2999 });
    hamperModel.findByIdAndUpdate.mockReturnValueOnce(updateQuery);
    const dto = {
      pricing: 2999,
      products: [{ product: productId.toString(), quantity: 2 }],
    };

    await expect(service.update(hamperId.toString(), dto)).resolves.toEqual({
      ...hamper,
      pricing: 2999,
    });
    expect(hamperModel.findByIdAndUpdate).toHaveBeenCalledWith(
      hamperId.toString(),
      dto,
      { new: true, runValidators: true },
    );
  });

  it('returns one lean hamper with lightweight populated products', async () => {
    const findQuery = queryResult(hamper);
    hamperModel.findById.mockReturnValueOnce(findQuery);

    await expect(service.findOne(hamperId.toString())).resolves.toBe(hamper);
    expect(findQuery.populate).toHaveBeenCalledWith({
      path: 'products.product',
      select: '_id productId name images pricing status isAvailable',
    });
    expect(findQuery.lean).toHaveBeenCalledTimes(1);
  });

  it('throws when the requested hamper does not exist', async () => {
    hamperModel.findById.mockReturnValueOnce(queryResult(null));
    await expect(service.findOne(hamperId.toString())).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('lists hampers with search, filters, pagination, and sorting', async () => {
    const findQuery = queryResult([hamper]);
    let capturedFilter: unknown;
    hamperModel.find.mockImplementationOnce((filter) => {
      capturedFilter = filter;
      return findQuery;
    });
    hamperModel.countDocuments.mockReturnValueOnce(queryResult(11));
    const query = Object.assign(new HamperQueryDto(), {
      search: 'gift.+',
      status: HAMPER_STATUS.ACTIVE,
      isAvailable: true,
      isFeatured: false,
      page: 2,
      limit: 10,
      sortBy: HamperSortBy.NAME,
      sortOrder: HamperSortOrder.ASC,
    });

    await expect(service.findAll(query)).resolves.toEqual({
      hampers: [hamper],
      pagination: { page: 2, limit: 10, total: 11, totalPages: 2 },
    });
    const filter = capturedFilter as {
      $or: Array<Record<string, RegExp>>;
      status: string;
      isAvailable: boolean;
      isFeatured: boolean;
    };
    expect(filter.$or.map((condition) => Object.keys(condition)[0])).toEqual([
      'name',
      'slug',
      'hamperId',
    ]);
    expect(filter.$or[0].name.source).toBe('gift\\.\\+');
    expect(filter).toEqual(
      expect.objectContaining({
        status: HAMPER_STATUS.ACTIVE,
        isAvailable: true,
        isFeatured: false,
      }),
    );
    expect(findQuery.sort).toHaveBeenCalledWith({ name: 1 });
    expect(findQuery.skip).toHaveBeenCalledWith(10);
    expect(findQuery.limit).toHaveBeenCalledWith(10);
    expect(hamperModel.countDocuments).toHaveBeenCalledWith(filter);
  });

  it('deletes and returns one lean hamper', async () => {
    const deleteQuery = queryResult(hamper);
    hamperModel.findByIdAndDelete.mockReturnValueOnce(deleteQuery);

    await expect(service.remove(hamperId.toString())).resolves.toBe(hamper);
    expect(deleteQuery.lean).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['findOne', () => service.findOne('invalid-id')],
    ['update', () => service.update('invalid-id', { name: 'New name' })],
    ['remove', () => service.remove('invalid-id')],
  ])('rejects an invalid ObjectId in %s', async (_name, action) => {
    await expect(action()).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects invalid product ObjectIds when the service is called directly', async () => {
    await expect(
      service.create({
        name: hamper.name,
        slug: hamper.slug,
        products: [{ product: 'invalid-id', quantity: 1 }],
        pricing: hamper.pricing,
      }),
    ).rejects.toThrow('Invalid product ID');
    expect(productModel.countDocuments).not.toHaveBeenCalled();
  });
});

describe('CreateHamperDto validation', () => {
  const validProductId = new Types.ObjectId().toString();
  const base = {
    name: 'Celebration Hamper',
    slug: 'celebration-hamper',
    pricing: 2499,
    products: [
      {
        product: validProductId,
        quantity: 1,
        customization: { text: true, images: false, spotifyLink: true },
      },
    ],
  };

  it('accepts nested per-product customization', async () => {
    const dto = plainToInstance(CreateHamperDto, base);
    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it.each([
    [{ ...base, products: [] }, 'missing products'],
    [
      { ...base, products: [{ product: validProductId, quantity: 0 }] },
      'quantity below one',
    ],
    [
      { ...base, products: [{ product: 'invalid-id', quantity: 1 }] },
      'invalid product ObjectId',
    ],
    [
      {
        ...base,
        images: Array.from(
          { length: HAMPER_MAX_IMAGES + 1 },
          (_, position) => ({
            url: `https://example.com/${position}.jpg`,
            position,
          }),
        ),
      },
      'too many images',
    ],
    [
      {
        ...base,
        tags: Array.from(
          { length: HAMPER_MAX_TAGS + 1 },
          (_, index) => `tag-${index}`,
        ),
      },
      'too many tags',
    ],
  ])('rejects %s (%s)', async (input) => {
    const dto = plainToInstance(CreateHamperDto, input);
    await expect(validate(dto)).resolves.not.toHaveLength(0);
  });
});
