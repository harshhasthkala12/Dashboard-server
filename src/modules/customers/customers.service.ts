import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { Product as DashboardProduct } from '../products/contracts/product.contract';
import { Customer, CustomerDocument } from './schemas/customer.schema';
import { Wishlist, WishlistDocument } from './schemas/wishlist.schema';

const CUSTOMER_LIST_FIELDS = '_id name phone orders createdAt updatedAt';
const CUSTOMER_DETAIL_FIELDS = '_id name phone';

// Matches the fields used by product cards in the dashboard.
const WISHLIST_PRODUCT_FIELDS = [
  '_id',
  'productId',
  'name',
  'category',
  'images',
  'pricing',
  'status',
  'isAvailable',
  'isFeatured',
].join(' ');

interface CustomerListRecord {
  _id: Types.ObjectId;
  name: string;
  phone: string;
  orders: Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

export interface CustomerDetailRecord {
  _id: Types.ObjectId;
  name: string;
  phone: string;
}

export type WishlistProductRecord = Pick<
  DashboardProduct,
  | 'productId'
  | 'name'
  | 'category'
  | 'images'
  | 'pricing'
  | 'status'
  | 'isAvailable'
  | 'isFeatured'
> & {
  _id: Types.ObjectId;
};

interface PopulatedWishlistRecord {
  customer: Types.ObjectId;
  products: WishlistProductRecord[];
}

export interface AdminCustomerListItem extends CustomerDetailRecord {
  createdAt: Date;
  updatedAt: Date;
  ordersCount: number;
  wishlistCount: number;
  wishlist: WishlistProductRecord[];
}

export interface AdminCustomerWishlist {
  customer: CustomerDetailRecord;
  products: WishlistProductRecord[];
}

@Injectable()
export class CustomersService {
  constructor(
    @InjectModel(Customer.name)
    private readonly customerModel: Model<CustomerDocument>,
    @InjectModel(Wishlist.name)
    private readonly wishlistModel: Model<WishlistDocument>,
  ) {}

  async findAll(): Promise<AdminCustomerListItem[]> {
    const customers = await this.customerModel
      .find()
      .select(CUSTOMER_LIST_FIELDS)
      .sort({ createdAt: -1 })
      .lean<CustomerListRecord[]>()
      .exec();

    if (customers.length === 0) return [];

    const wishlists = await this.wishlistModel
      .find({ customer: { $in: customers.map(({ _id }) => _id) } })
      .select('customer products')
      .populate<{ products: WishlistProductRecord[] }>({
        path: 'products',
        select: WISHLIST_PRODUCT_FIELDS,
      })
      .lean<PopulatedWishlistRecord[]>()
      .exec();

    const productsByCustomer = new Map(
      wishlists.map(({ customer, products }) => [
        customer.toString(),
        products,
      ]),
    );

    return customers.map((customer) => {
      const wishlist = productsByCustomer.get(customer._id.toString()) ?? [];

      return {
        _id: customer._id,
        name: customer.name,
        phone: customer.phone,
        createdAt: customer.createdAt,
        updatedAt: customer.updatedAt,
        ordersCount: customer.orders.length,
        wishlistCount: wishlist.length,
        wishlist,
      };
    });
  }

  async findWishlist(customerId: string): Promise<AdminCustomerWishlist> {
    this.validateCustomerId(customerId);
    const objectId = new Types.ObjectId(customerId);

    const [customer, wishlist] = await Promise.all([
      this.customerModel
        .findById(objectId)
        .select(CUSTOMER_DETAIL_FIELDS)
        .lean<CustomerDetailRecord>()
        .exec(),
      this.wishlistModel
        .findOne({ customer: objectId })
        .select('products')
        .populate<{ products: WishlistProductRecord[] }>({
          path: 'products',
          select: WISHLIST_PRODUCT_FIELDS,
        })
        .lean<Pick<PopulatedWishlistRecord, 'products'>>()
        .exec(),
    ]);

    if (!customer) throw new NotFoundException('Customer not found');

    return {
      customer,
      products: wishlist?.products ?? [],
    };
  }

  private validateCustomerId(customerId: string) {
    if (!Types.ObjectId.isValid(customerId))
      throw new BadRequestException('Invalid customer ID');
  }
}
