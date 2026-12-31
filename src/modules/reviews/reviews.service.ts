import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model, ClientSession, Types } from 'mongoose';
import {
  Customer,
  CustomerDocument,
} from '../customers/schemas/customer.schema';
import { Product, ProductDocument } from '../products/schemas/product.schema';
import {
  CreateReviewDto,
  AdminCreateReviewDto,
  AdminReviewQueryDto,
  EditReviewDto,
  ReviewQueryDto,
} from './dto/review.dto';
import { Review, ReviewDocument } from './schemas/review.schema';
import { calculateApprovedRating } from './approved-rating';
import { ReviewActor } from './review-auth.guard';

const PUBLIC_REVIEW_FIELDS =
  'product_id customer_name rating comment images createdAt updatedAt';
const ADMIN_REVIEW_FIELDS = `${PUBLIC_REVIEW_FIELDS} status`;

@Injectable()
export class ReviewsService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Review.name) private readonly reviews: Model<ReviewDocument>,
    @InjectModel(Product.name)
    private readonly products: Model<ProductDocument>,
    @InjectModel(Customer.name)
    private readonly customers: Model<CustomerDocument>,
  ) {}

  async create(dto: CreateReviewDto, actor?: ReviewActor) {
    this.validateId(dto.product_id, 'product');
    if (actor?.kind === 'admin')
      throw new ForbiddenException('Use the admin endpoint');
    return this.connection.transaction(async (session) => {
      const customer =
        actor?.kind === 'customer'
          ? await this.customers
              .findOne({ firebaseUid: this.customerUid(actor) })
              .session(session)
              .exec()
          : null;
      if (actor?.kind === 'customer' && !customer)
        throw new NotFoundException('Customer not found');
      return this.insert(
        dto,
        this.name(customer?.name ?? dto.customer_name),
        customer,
        session,
      );
    });
  }

  async adminCreate(dto: AdminCreateReviewDto, actor: ReviewActor) {
    this.admin(actor);
    this.validateId(dto.product_id, 'product');
    if (dto.customer_id) this.validateId(dto.customer_id, 'customer');
    return this.connection.transaction(async (session) => {
      const customer = dto.customer_id
        ? await this.customers.findById(dto.customer_id).session(session).exec()
        : null;
      if (dto.customer_id && !customer)
        throw new NotFoundException('Customer not found');
      return this.insert(
        dto,
        this.name(customer?.name ?? dto.customer_name),
        customer,
        session,
      );
    });
  }

  private async insert(
    dto: CreateReviewDto,
    customerName: string,
    customer: CustomerDocument | null,
    session: ClientSession,
  ) {
    const product = await this.products
      .findById(dto.product_id)
      .session(session)
      .exec();
    if (!product) throw new NotFoundException('Product not found');
    const [review] = await this.reviews.create(
      [
        {
          product_id: product._id,
          ...(customer ? { customer_id: customer._id } : {}),
          customer_name: customerName,
          rating: dto.rating,
          comment: dto.comment.trim(),
          images: dto.images ?? [],
          status: 'pending',
        },
      ],
      { session },
    );
    await this.products.updateOne(
      { _id: product._id },
      { $addToSet: { review_id: review._id } },
      { session },
    );
    if (customer)
      await this.customers.updateOne(
        { _id: customer._id },
        { $addToSet: { reviews: review._id } },
        { session },
      );
    await this.syncRatings(product._id, customer?._id, session);
    return this.publicReview(review);
  }

  async productReviews(productId: string, query: ReviewQueryDto) {
    this.validateId(productId, 'product');
    if (!(await this.products.exists({ _id: productId })))
      throw new NotFoundException('Product not found');
    const filter = {
      product_id: new Types.ObjectId(productId),
      status: 'approved' as const,
    };
    const sort: Record<string, 1 | -1> =
      query.sort === 'highest'
        ? { rating: -1, createdAt: -1, _id: -1 }
        : { createdAt: -1, _id: -1 };
    const [reviews, total] = await Promise.all([
      this.reviews
        .find(filter)
        .select(PUBLIC_REVIEW_FIELDS)
        .sort(sort)
        .skip((query.page - 1) * query.limit)
        .limit(query.limit)
        .lean()
        .exec(),
      this.reviews.countDocuments(filter).exec(),
    ]);
    return { reviews, total, pagination: this.pagination(query, total) };
  }

  async one(reviewId: string) {
    this.validateId(reviewId, 'review');
    const review = await this.reviews
      .findOne({ _id: reviewId, status: 'approved' })
      .select(PUBLIC_REVIEW_FIELDS)
      .populate('product_id', '_id productId name slug')
      .lean()
      .exec();
    if (!review) throw new NotFoundException('Review not found');
    return review;
  }

  async customerReviews(
    customerId: string,
    query: ReviewQueryDto,
    actor: ReviewActor,
  ) {
    this.validateId(customerId, 'customer');
    const uid = this.customerUid(actor);
    const customer = await this.customers
      .findById(customerId)
      .select('_id firebaseUid reviews')
      .lean()
      .exec();
    if (!customer) throw new NotFoundException('Customer not found');
    if (customer.firebaseUid !== uid)
      throw new ForbiddenException('Not your reviews');
    const filter = { _id: { $in: customer.reviews ?? [] } };
    const [reviews, total] = await Promise.all([
      this.reviews
        .find(filter)
        .select(PUBLIC_REVIEW_FIELDS)
        .populate('product_id', '_id productId name slug')
        .sort({ createdAt: -1, _id: -1 })
        .skip((query.page - 1) * query.limit)
        .limit(query.limit)
        .lean()
        .exec(),
      this.reviews.countDocuments(filter).exec(),
    ]);
    return { reviews, total, pagination: this.pagination(query, total) };
  }

  async adminReviews(query: AdminReviewQueryDto, actor: ReviewActor) {
    this.admin(actor);
    const filter: Record<string, unknown> = {};
    if (query.product_id) {
      this.validateId(query.product_id, 'product');
      filter.product_id = new Types.ObjectId(query.product_id);
    }
    if (query.customer_name?.trim()) {
      const escaped = query.customer_name
        .trim()
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.customer_name = { $regex: escaped, $options: 'i' };
    }
    const [reviews, total] = await Promise.all([
      this.reviews
        .find(filter)
        .select(ADMIN_REVIEW_FIELDS)
        .populate('product_id', '_id productId name slug')
        .sort({ createdAt: -1, _id: -1 })
        .skip((query.page - 1) * query.limit)
        .limit(query.limit)
        .lean()
        .exec(),
      this.reviews.countDocuments(filter).exec(),
    ]);
    return { reviews, total, pagination: this.pagination(query, total) };
  }

  async update(reviewId: string, dto: EditReviewDto, actor: ReviewActor) {
    this.validateId(reviewId, 'review');
    return this.connection.transaction(async (session) => {
      const review = await this.reviews
        .findById(reviewId)
        .session(session)
        .exec();
      if (!review) throw new NotFoundException('Review not found');
      if (actor.kind !== 'admin')
        await this.assertOwner(review._id, this.customerUid(actor), session);
      if (dto.rating !== undefined) review.rating = dto.rating;
      if (dto.comment !== undefined) review.comment = dto.comment.trim();
      if (dto.images !== undefined) review.images = dto.images;
      if (actor.kind === 'customer') review.status = 'pending';
      await review.save({ session });
      const customer = await this.customers
        .findOne({ reviews: review._id })
        .session(session)
        .exec();
      await this.syncRatings(review.product_id, customer?._id, session);
      return this.publicReview(review);
    });
  }

  async moderate(
    reviewId: string,
    status: 'approved' | 'rejected',
    actor: ReviewActor,
  ) {
    this.admin(actor);
    this.validateId(reviewId, 'review');
    return this.connection.transaction(async (session) => {
      const review = await this.reviews
        .findById(reviewId)
        .session(session)
        .exec();
      if (!review) throw new NotFoundException('Review not found');
      review.status = status;
      await review.save({ session });
      const customer = await this.customers
        .findOne({ reviews: review._id })
        .session(session)
        .exec();
      await this.syncRatings(review.product_id, customer?._id, session);
      return this.publicReview(review);
    });
  }

  async remove(reviewId: string, actor: ReviewActor) {
    this.validateId(reviewId, 'review');
    return this.connection.transaction(async (session) => {
      const review = await this.reviews
        .findById(reviewId)
        .session(session)
        .exec();
      if (!review) throw new NotFoundException('Review not found');
      if (actor.kind !== 'admin')
        await this.assertOwner(review._id, this.customerUid(actor), session);
      const customer = await this.customers
        .findOne({ reviews: review._id })
        .session(session)
        .exec();
      await this.reviews.deleteOne({ _id: review._id }, { session });
      await this.products.updateOne(
        { _id: review.product_id },
        { $pull: { review_id: review._id } },
        { session },
      );
      if (customer)
        await this.customers.updateOne(
          { _id: customer._id },
          { $pull: { reviews: review._id } },
          { session },
        );
      await this.syncRatings(review.product_id, customer?._id, session);
      return { deleted: true, reviewId };
    });
  }

  private async syncRatings(
    productId: Types.ObjectId,
    customerId: Types.ObjectId | undefined,
    session: ClientSession,
  ) {
    const productRating = await calculateApprovedRating(
      this.reviews,
      productId,
      session,
    );
    await this.products.updateOne(
      { _id: productId },
      { $set: { rating: productRating } },
      { session },
    );
    if (customerId) {
      const customer = await this.customers
        .findById(customerId)
        .select('reviews')
        .session(session)
        .lean()
        .exec();
      const customerRating = await this.average(
        { _id: { $in: customer?.reviews ?? [] }, status: 'approved' },
        session,
      );
      await this.customers.updateOne(
        { _id: customerId },
        { $set: { rating: customerRating } },
        { session },
      );
    }
  }

  private async average(
    filter: Record<string, unknown>,
    session: ClientSession,
  ): Promise<number> {
    const result = await this.reviews
      .aggregate<{ average: number }>([
        { $match: filter },
        { $group: { _id: null, average: { $avg: '$rating' } } },
      ])
      .session(session)
      .exec();
    return Math.round((result[0]?.average ?? 0) * 10) / 10;
  }

  private async assertOwner(
    reviewId: Types.ObjectId,
    uid: string,
    session: ClientSession,
  ) {
    const customer = await this.customers
      .findOne({ firebaseUid: uid, reviews: reviewId })
      .session(session)
      .lean()
      .exec();
    if (!customer) throw new ForbiddenException('Not your review');
  }

  private customerUid(actor: ReviewActor): string {
    if (actor.kind !== 'customer' || !actor.uid)
      throw new ForbiddenException('Customer authentication required');
    return actor.uid;
  }

  private admin(actor: ReviewActor) {
    if (actor.kind !== 'admin')
      throw new ForbiddenException('Administrator authentication required');
  }

  private name(value: string | undefined): string {
    const name = value?.trim();
    if (!name || name.length > 200)
      throw new BadRequestException('Valid customer name required');
    return name;
  }

  private validateId(id: string, label: string) {
    if (!Types.ObjectId.isValid(id))
      throw new BadRequestException(`Invalid ${label} ID`);
  }

  private pagination(query: ReviewQueryDto, total: number) {
    return {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    };
  }

  private publicReview(review: ReviewDocument) {
    return {
      _id: review._id,
      product_id: review.product_id,
      customer_name: review.customer_name,
      rating: review.rating,
      comment: review.comment,
      images: review.images,
      status: review.status,
      createdAt: review.createdAt,
      updatedAt: review.updatedAt,
    };
  }
}
