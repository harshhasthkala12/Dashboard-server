import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { model, Types } from 'mongoose';
import { CreateReviewDto, EditReviewDto } from './dto/review.dto';
import { ReviewAuthGuard } from './review-auth.guard';
import { Review, ReviewSchema } from './schemas/review.schema';
import { ReviewsService } from './reviews.service';

describe('Reviews', () => {
  it('validates integer ratings, product IDs and nonempty comments', async () => {
    const invalid = plainToInstance(CreateReviewDto, {
      product_id: 'bad',
      rating: 3.5,
      comment: '',
    });
    expect(await validate(invalid)).toHaveLength(3);
    const valid = plainToInstance(CreateReviewDto, {
      product_id: new Types.ObjectId().toString(),
      rating: 5,
      comment: 'Great',
    });
    expect(await validate(valid)).toHaveLength(0);
    expect(
      await validate(
        plainToInstance(CreateReviewDto, {
          product_id: new Types.ObjectId().toString(),
          rating: 5,
          comment: '   ',
        }),
      ),
    ).not.toHaveLength(0);
    const changingProduct = plainToInstance(EditReviewDto, {
      product_id: new Types.ObjectId().toString(),
    });
    expect(
      await validate(changingProduct, {
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    ).toHaveLength(1);
    for (const Dto of [CreateReviewDto, EditReviewDto]) {
      const obsoleteFields = plainToInstance(Dto, {
        title: 'Old title',
        status: 'pending',
      });
      const errors = await validate(obsoleteFields, {
        whitelist: true,
        forbidNonWhitelisted: true,
      });
      expect(errors.map((error) => error.property)).toEqual(
        expect.arrayContaining(['title', 'status']),
      );
    }
  });

  it('sets defaults and rejects fractional ratings at the schema layer', async () => {
    const ReviewModel = model(Review.name, ReviewSchema);
    const review = new ReviewModel({
      product_id: new Types.ObjectId(),
      customer_name: 'Asha',
      rating: 4,
      comment: 'Nice',
    });
    expect(review.images).toEqual([]);
    expect(review.status).toBe('pending');
    expect(review.image_paths).toEqual([]);
    expect(Object.keys(ReviewSchema.paths)).not.toContain('title');
    await expect(review.validate()).resolves.toBeUndefined();
    review.rating = 2.5;
    await expect(review.validate()).rejects.toThrow();
    expect(ReviewSchema.path('customer_id').instance).toBe('ObjectId');
    expect(ReviewSchema.path('images').instance).toBe('Array');
    expect(ReviewSchema.get('collection')).toBe('reviews');
    expect(ReviewSchema.indexes()).toHaveLength(3);
    expect(ReviewSchema.indexes()).toEqual(
      expect.arrayContaining([
        [
          { product_id: 1, customer_id: 1 },
          expect.objectContaining({
            unique: true,
            partialFilterExpression: { customer_id: { $exists: true } },
          }),
        ],
        [{ product_id: 1, status: 1, createdAt: -1 }, expect.any(Object)],
      ]),
    );
  });

  it('rounds averages across all reviews and returns zero for no reviews', async () => {
    const exec = jest
      .fn()
      .mockResolvedValueOnce([{ average: 4.666666 }])
      .mockResolvedValueOnce([]);
    const session = jest.fn(() => ({ exec }));
    const aggregate = jest.fn(() => ({ session }));
    const service = new ReviewsService(
      {} as never,
      { aggregate } as never,
      {} as never,
      {} as never,
    );
    const id = new Types.ObjectId();
    expect(await service['average']({ product_id: id }, {} as never)).toBe(4.7);
    expect(await service['average']({ _id: { $in: [id] } }, {} as never)).toBe(
      0,
    );
    expect(aggregate).toHaveBeenCalledWith([
      { $match: { _id: { $in: [id] } } },
      { $group: { _id: null, average: { $avg: '$rating' } } },
    ]);
  });
});

describe('ReviewAuthGuard', () => {
  const firebase = { verifyCustomerToken: jest.fn() };
  const jwt = { verifyAsync: jest.fn() };
  const config = { getOrThrow: jest.fn(() => 'test-secret') };
  const guard = new ReviewAuthGuard(
    firebase as never,
    jwt as never,
    config as never,
  );

  beforeEach(() => jest.clearAllMocks());

  it('uses verified Firebase identity for customer writes', async () => {
    firebase.verifyCustomerToken.mockResolvedValue('customer-uid');
    const request = {
      method: 'POST',
      headers: { authorization: 'Bearer firebase-token' },
    } as Record<string, unknown>;
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as never;
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.reviewActor).toEqual({
      kind: 'customer',
      uid: 'customer-uid',
    });
    expect(jwt.verifyAsync).not.toHaveBeenCalled();
  });

  it('accepts dashboard JWT for admin writes', async () => {
    firebase.verifyCustomerToken.mockRejectedValue(
      new Error('Invalid Firebase token'),
    );
    jwt.verifyAsync.mockResolvedValue({
      sub: 'admin@example.com',
      email: 'admin@example.com',
    });
    const request = {
      method: 'DELETE',
      headers: { authorization: 'Bearer admin-token' },
    } as Record<string, unknown>;
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as never;
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.reviewActor).toEqual({
      kind: 'admin',
      email: 'admin@example.com',
    });
    request.method = 'PUT';
    await expect(guard.canActivate(context)).resolves.toBe(true);
    request.method = 'GET';
    request.url = '/reviews/admin?page=1';
    await expect(guard.canActivate(context)).resolves.toBe(true);
    request.method = 'POST';
    request.url = '/reviews/admin';
    await expect(guard.canActivate(context)).resolves.toBe(true);
    request.method = 'PATCH';
    request.url = '/reviews/507f1f77bcf86cd799439011';
    await expect(guard.canActivate(context)).rejects.toThrow();
  });
});
