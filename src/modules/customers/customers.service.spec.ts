import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { CustomersService } from './customers.service';

function queryResult<T>(result: T) {
  const query = {
    select: jest.fn(),
    sort: jest.fn(),
    populate: jest.fn(),
    lean: jest.fn(),
    exec: jest.fn().mockResolvedValue(result),
  };
  query.select.mockReturnValue(query);
  query.sort.mockReturnValue(query);
  query.populate.mockReturnValue(query);
  query.lean.mockReturnValue(query);
  return query;
}

describe('CustomersService', () => {
  const customerId = new Types.ObjectId();
  const secondCustomerId = new Types.ObjectId();
  const productId = new Types.ObjectId();
  const createdAt = new Date('2026-09-01T12:00:00.000Z');
  const updatedAt = new Date('2026-09-02T12:00:00.000Z');
  const customerModel = {
    find: jest.fn(),
    findById: jest.fn(),
  };
  const wishlistModel = {
    find: jest.fn(),
    findOne: jest.fn(),
  };
  const service = new CustomersService(
    customerModel as never,
    wishlistModel as never,
  );

  beforeEach(() => jest.clearAllMocks());

  it('lists all customers with batched populated wishlists and array counts', async () => {
    const customerQuery = queryResult([
      {
        _id: customerId,
        name: 'Asha',
        phone: '+919876543210',
        orders: [new Types.ObjectId(), new Types.ObjectId()],
        createdAt,
        updatedAt,
      },
      {
        _id: secondCustomerId,
        name: 'Ravi',
        phone: '+919876543211',
        orders: [],
        createdAt,
        updatedAt,
      },
    ]);
    const product = {
      _id: productId,
      productId: 'AbC123xyz0',
      name: 'Photo Frame',
      category: new Types.ObjectId(),
      images: [],
      pricing: 1499,
      status: 'active',
      isAvailable: true,
      isFeatured: false,
    };
    const wishlistQuery = queryResult([
      { customer: customerId, products: [product] },
    ]);
    customerModel.find.mockReturnValueOnce(customerQuery);
    wishlistModel.find.mockReturnValueOnce(wishlistQuery);

    await expect(service.findAll()).resolves.toEqual([
      {
        _id: customerId,
        name: 'Asha',
        phone: '+919876543210',
        createdAt,
        updatedAt,
        ordersCount: 2,
        wishlistCount: 1,
        wishlist: [product],
      },
      {
        _id: secondCustomerId,
        name: 'Ravi',
        phone: '+919876543211',
        createdAt,
        updatedAt,
        ordersCount: 0,
        wishlistCount: 0,
        wishlist: [],
      },
    ]);
    expect(wishlistModel.find).toHaveBeenCalledTimes(1);
    expect(wishlistModel.find).toHaveBeenCalledWith({
      customer: { $in: [customerId, secondCustomerId] },
    });
    expect(customerQuery.select).toHaveBeenCalledWith(
      '_id name phone orders createdAt updatedAt',
    );
    expect(wishlistQuery.populate).toHaveBeenCalledWith({
      path: 'products',
      select:
        '_id productId name category images pricing status isAvailable isFeatured',
    });
    expect(customerQuery.lean).toHaveBeenCalledTimes(1);
    expect(wishlistQuery.lean).toHaveBeenCalledTimes(1);
  });

  it('does not query wishlists when there are no customers', async () => {
    customerModel.find.mockReturnValueOnce(queryResult([]));

    await expect(service.findAll()).resolves.toEqual([]);
    expect(wishlistModel.find).not.toHaveBeenCalled();
  });

  it('returns an empty product array when a customer has no wishlist', async () => {
    const customer = {
      _id: customerId,
      name: 'Asha',
      phone: '+919876543210',
    };
    customerModel.findById.mockReturnValueOnce(queryResult(customer));
    const wishlistQuery = queryResult(null);
    wishlistModel.findOne.mockReturnValueOnce(wishlistQuery);

    await expect(service.findWishlist(customerId.toString())).resolves.toEqual({
      customer,
      products: [],
    });
    expect(wishlistModel.findOne).toHaveBeenCalledWith({
      customer: customerId,
    });
    expect(wishlistQuery.populate).toHaveBeenCalledWith({
      path: 'products',
      select:
        '_id productId name category images pricing status isAvailable isFeatured',
    });
  });

  it('rejects an invalid customer ID before querying MongoDB', async () => {
    await expect(
      service.findWishlist('not-an-object-id'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(customerModel.findById).not.toHaveBeenCalled();
    expect(wishlistModel.findOne).not.toHaveBeenCalled();
  });

  it('returns not found for a valid ID without a customer', async () => {
    customerModel.findById.mockReturnValueOnce(queryResult(null));
    wishlistModel.findOne.mockReturnValueOnce(queryResult(null));

    await expect(
      service.findWishlist(customerId.toString()),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
