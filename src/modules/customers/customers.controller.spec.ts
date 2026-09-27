import { RequestMethod } from '@nestjs/common';
import {
  GUARDS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
} from '@nestjs/common/constants';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

describe('CustomersController', () => {
  it('registers the admin customer base route behind the admin JWT guard', () => {
    const findAll = Object.getOwnPropertyDescriptor(
      CustomersController.prototype,
      'findAll',
    )?.value as object;
    const findWishlist = Object.getOwnPropertyDescriptor(
      CustomersController.prototype,
      'findWishlist',
    )?.value as object;

    expect(Reflect.getMetadata(PATH_METADATA, CustomersController)).toBe(
      'admin/customers',
    );
    expect(Reflect.getMetadata(GUARDS_METADATA, CustomersController)).toEqual([
      JwtAuthGuard,
    ]);
    expect(Reflect.getMetadata(PATH_METADATA, findAll)).toBe('/');
    expect(Reflect.getMetadata(PATH_METADATA, findWishlist)).toBe(
      ':customerId/wishlist',
    );
    expect(Reflect.getMetadata(METHOD_METADATA, findAll)).toBe(
      RequestMethod.GET,
    );
    expect(Reflect.getMetadata(METHOD_METADATA, findWishlist)).toBe(
      RequestMethod.GET,
    );
  });

  it('delegates both read-only endpoints to the service', async () => {
    const customersService = {
      findAll: jest.fn().mockResolvedValue([]),
      findWishlist: jest.fn().mockResolvedValue({
        customer: {},
        products: [],
      }),
    };
    const controller = new CustomersController(
      customersService as unknown as CustomersService,
    );

    await expect(controller.findAll()).resolves.toEqual([]);
    await expect(controller.findWishlist('customer-id')).resolves.toEqual({
      customer: {},
      products: [],
    });
    expect(customersService.findAll).toHaveBeenCalledTimes(1);
    expect(customersService.findWishlist).toHaveBeenCalledWith('customer-id');
  });
});
