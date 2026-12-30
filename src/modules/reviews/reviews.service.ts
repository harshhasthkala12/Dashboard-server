import {
  BadRequestException,
  ConflictException,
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
  EditReviewDto,
  ReviewQueryDto,
} from './dto/review.dto';
import { Review, ReviewDocument } from './schemas/review.schema';
import { ReviewActor } from './review-auth.guard';

const PUBLIC_REVIEW_FIELDS =
  'product_id customer_id rating comment images createdAt updatedAt';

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

  async create(dto: CreateReviewDto, actor: ReviewActor) {
    const uid = this.customerUid(actor);
    this.validateId(dto.product_id, 'product');
    try {
      return await this.connection.transaction(async (session) => {
        const customer = await this.customers
          .findOne({ firebaseUid: uid })
          .session(session)
          .exec();
        const product = await this.products
          .findById(dto.product_id)
          .session(session)
          .exec();
        if (!customer) throw new NotFoundException('Customer not found');
        if (!product) throw new NotFoundException('Product not found');
        const existing = await this.reviews
          .findOne({
            product_id: product._id,
            customer_id: customer._id,
          })
          .session(session)
          .exec();
        if (existing)
          throw new ConflictException('You already reviewed this product');
        const [review] = await this.reviews.create(
          [
            {
              product_id: product._id,
              customer_id: customer._id,
              rating: dto.rating,
              comment: dto.comment.trim(),
              images: dto.images ?? [],
            },
          ],
          { session },
        );
        await this.products.updateOne(
          { _id: product._id },
          { $addToSet: { review_id: review._id } },
          { session },
        );
        await this.customers.updateOne(
          { _id: customer._id },
          { $addToSet: { review_id: review._id } },
          { session },
        );
        await this.syncRatings(product._id, customer._id, session);
        return this.publicReview(review);
      });
    } catch (error) {
      this.handleDuplicate(error);
    }
  }

  async productReviews(productId: string, query: ReviewQueryDto) {
    this.validateId(productId, 'product');
    if (!(await this.products.exists({ _id: productId })))
      throw new NotFoundException('Product not found');
    const filter = { product_id: new Types.ObjectId(productId) };
    const sort: Record<string, 1 | -1> =
      query.sort === 'highest'
        ? { rating: -1, createdAt: -1, _id: -1 }
        : { createdAt: -1, _id: -1 };
    const [reviews, total] = await Promise.all([
      this.reviews
        .find(filter)
        .select(PUBLIC_REVIEW_FIELDS)
        .populate('customer_id', '_id name')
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
      .findById(reviewId)
      .select(PUBLIC_REVIEW_FIELDS)
      .populate('customer_id', '_id name')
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
      .select('_id firebaseUid')
      .lean()
      .exec();
    if (!customer) throw new NotFoundException('Customer not found');
    if (customer.firebaseUid !== uid)
      throw new ForbiddenException('Not your reviews');
    const filter = { customer_id: new Types.ObjectId(customerId) };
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

  async update(reviewId: string, dto: EditReviewDto, actor: ReviewActor) {
    this.validateId(reviewId, 'review');
    const uid = this.customerUid(actor);
    return this.connection.transaction(async (session) => {
      const review = await this.reviews
        .findById(reviewId)
        .session(session)
        .exec();
      if (!review) throw new NotFoundException('Review not found');
      await this.assertOwner(review.customer_id, uid, session);
      if (dto.rating !== undefined) review.rating = dto.rating;
      if (dto.comment !== undefined) review.comment = dto.comment.trim();
      if (dto.images !== undefined) review.images = dto.images;
      await review.save({ session });
      await this.syncRatings(review.product_id, review.customer_id, session);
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
        await this.assertOwner(
          review.customer_id,
          this.customerUid(actor),
          session,
        );
      await this.reviews.deleteOne({ _id: review._id }, { session });
      await this.products.updateOne(
        { _id: review.product_id },
        { $pull: { review_id: review._id } },
        { session },
      );
      await this.customers.updateOne(
        { _id: review.customer_id },
        { $pull: { review_id: review._id } },
        { session },
      );
      await this.syncRatings(review.product_id, review.customer_id, session);
      return { deleted: true, reviewId };
    });
  }

  private async syncRatings(
    productId: Types.ObjectId,
    customerId: Types.ObjectId,
    session: ClientSession,
  ) {
    const productRating = await this.average('product_id', productId, session);
    const customerRating = await this.average(
      'customer_id',
      customerId,
      session,
    );
    await this.products.updateOne(
      { _id: productId },
      { $set: { rating: productRating } },
      { session },
    );
    await this.customers.updateOne(
      { _id: customerId },
      { $set: { rating: customerRating } },
      { session },
    );
  }

  private async average(
    field: 'product_id' | 'customer_id',
    id: Types.ObjectId,
    session: ClientSession,
  ): Promise<number> {
    const result = await this.reviews
      .aggregate<{ average: number }>([
        { $match: { [field]: id } },
        { $group: { _id: null, average: { $avg: '$rating' } } },
      ])
      .session(session)
      .exec();
    return Math.round((result[0]?.average ?? 0) * 10) / 10;
  }

  private async assertOwner(
    customerId: Types.ObjectId,
    uid: string,
    session: ClientSession,
  ) {
    const customer = await this.customers
      .findById(customerId)
      .select('firebaseUid')
      .session(session)
      .lean()
      .exec();
    if (!customer || customer.firebaseUid !== uid)
      throw new ForbiddenException('Not your review');
  }

  private customerUid(actor: ReviewActor): string {
    if (actor.kind !== 'customer' || !actor.uid)
      throw new ForbiddenException('Customer authentication required');
    return actor.uid;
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
      customer_id: review.customer_id,
      rating: review.rating,
      comment: review.comment,
      images: review.images,
      createdAt: review.createdAt,
      updatedAt: review.updatedAt,
    };
  }

  private handleDuplicate(error: unknown): never {
    if (error instanceof ConflictException) throw error;
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 11000
    )
      throw new ConflictException('You already reviewed this product');
    throw error;
  }
}
