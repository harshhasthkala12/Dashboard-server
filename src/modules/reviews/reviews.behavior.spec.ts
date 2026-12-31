/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/require-await -- minimal in-memory Mongoose test doubles */
import { Types } from 'mongoose';
import { ReviewsService } from './reviews.service';

type Row = Record<string, any>;
const id = () => new Types.ObjectId();
function query(value: () => any) {
  const q: Row = {};
  for (const method of [
    'session',
    'select',
    'populate',
    'sort',
    'skip',
    'limit',
    'lean',
  ])
    q[method] = () => q;
  q.exec = async () => value();
  return q;
}

function fixture() {
  const product: Row = { _id: id(), name: 'Gift', review_id: [], rating: 0 };
  const customer: Row = {
    _id: id(),
    firebaseUid: 'uid',
    name: 'Asha',
    reviews: [],
    rating: 0,
  };
  const rows: Row[] = [];
  const matches = (row: Row, filter: Row) =>
    Object.entries(filter).every(([key, value]) => {
      if (key === '_id' && value && typeof value === 'object' && '$in' in value)
        return (value.$in as Types.ObjectId[]).some(
          (item) => String(item) === String(row._id),
        );
      if (key === 'reviews')
        return row.reviews?.some(
          (item: Types.ObjectId) => String(item) === String(value),
        );
      return String(row[key]) === String(value);
    });
  const reviewModel = {
    create: jest.fn(async ([value]: Row[]) => {
      const review: Row = {
        _id: id(),
        ...value,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      review.save = jest.fn(async () => review);
      rows.push(review);
      return [review];
    }),
    find: jest.fn((filter: Row) =>
      query(() => rows.filter((row) => matches(row, filter))),
    ),
    findById: jest.fn((reviewId: string) =>
      query(
        () => rows.find((row) => String(row._id) === String(reviewId)) ?? null,
      ),
    ),
    countDocuments: jest.fn((filter: Row) =>
      query(() => rows.filter((row) => matches(row, filter)).length),
    ),
    deleteOne: jest.fn(async (filter: Row) => {
      const index = rows.findIndex(
        (row) => String(row._id) === String(filter._id),
      );
      if (index >= 0) rows.splice(index, 1);
    }),
    aggregate: jest.fn((pipeline: Row[]) =>
      query(() => {
        const selected = rows.filter((row) => matches(row, pipeline[0].$match));
        return selected.length
          ? [
              {
                average:
                  selected.reduce((sum, row) => sum + row.rating, 0) /
                  selected.length,
              },
            ]
          : [];
      }),
    ),
  };
  const productModel = {
    findById: jest.fn(() => query(() => product)),
    exists: jest.fn(async () => true),
    updateOne: jest.fn(async (_filter: Row, update: Row) => {
      if (
        update.$addToSet &&
        !product.review_id.some(
          (item: Types.ObjectId) =>
            String(item) === String(update.$addToSet.review_id),
        )
      )
        product.review_id.push(update.$addToSet.review_id);
      if (update.$pull)
        product.review_id = product.review_id.filter(
          (item: Types.ObjectId) =>
            String(item) !== String(update.$pull.review_id),
        );
      if (update.$set) product.rating = update.$set.rating;
    }),
  };
  const customerModel = {
    findOne: jest.fn((filter: Row) =>
      query(() => (matches(customer, filter) ? customer : null)),
    ),
    findById: jest.fn((customerId: string) =>
      query(() =>
        String(customer._id) === String(customerId) ? customer : null,
      ),
    ),
    updateOne: jest.fn(async (_filter: Row, update: Row) => {
      if (update.$addToSet) customer.reviews.push(update.$addToSet.reviews);
      if (update.$pull)
        customer.reviews = customer.reviews.filter(
          (item: Types.ObjectId) =>
            String(item) !== String(update.$pull.reviews),
        );
      if (update.$set) customer.rating = update.$set.rating;
    }),
  };
  const connection = {
    transaction: (work: (session: Row) => Promise<unknown>) => work({}),
  };
  const service = new ReviewsService(
    connection as never,
    reviewModel as never,
    productModel as never,
    customerModel as never,
  );
  return {
    service,
    product,
    customer,
    rows,
    reviewModel,
    productModel,
    customerModel,
  };
}

describe('review behavior', () => {
  it('creates a guest review without linking a Customer', async () => {
    const f = fixture();
    const review = await f.service.create({
      product_id: String(f.product._id),
      customer_name: '  Guest  ',
      rating: 4,
      comment: 'Nice',
    });
    expect(review.customer_name).toBe('Guest');
    expect(f.customer.reviews).toHaveLength(0);
    expect(f.product.review_id).toEqual([review._id]);
  });

  it('creates an authenticated review with a name snapshot and Customer link', async () => {
    const f = fixture();
    const review = await f.service.create(
      { product_id: String(f.product._id), rating: 5, comment: 'Great' },
      { kind: 'customer', uid: 'uid' },
    );
    expect(review.customer_name).toBe('Asha');
    expect(f.customer.reviews).toEqual([review._id]);
    expect(f.customer.rating).toBe(0);
    expect(f.product.rating).toBe(0);
  });

  it('creates linked admin historical reviews', async () => {
    const f = fixture();
    const review = await f.service.adminCreate(
      {
        product_id: String(f.product._id),
        customer_id: String(f.customer._id),
        rating: 3,
        comment: 'Older',
      },
      { kind: 'admin' },
    );
    expect(review.customer_name).toBe('Asha');
    expect(f.customer.reviews).toEqual([review._id]);
    expect(f.rows[0].customer_id).toEqual(f.customer._id);
    expect(f.rows[0].status).toBe('pending');
  });

  it('creates unlinked admin historical reviews', async () => {
    const f = fixture();
    await f.service.adminCreate(
      {
        product_id: String(f.product._id),
        customer_name: ' Previous buyer ',
        rating: 2,
        comment: 'Older',
      },
      { kind: 'admin' },
    );
    expect(f.rows[0].customer_name).toBe('Previous buyer');
    expect(f.customer.reviews).toHaveLength(0);
  });

  it('lists only reviews in the authenticated Customer array', async () => {
    const f = fixture();
    const linked = await f.service.create(
      { product_id: String(f.product._id), rating: 5, comment: 'Linked' },
      { kind: 'customer', uid: 'uid' },
    );
    await f.service.create({
      product_id: String(f.product._id),
      customer_name: 'Guest',
      rating: 1,
      comment: 'Guest',
    });
    const result = await f.service.customerReviews(
      String(f.customer._id),
      { page: 1, limit: 20 },
      { kind: 'customer', uid: 'uid' },
    );
    expect(result.total).toBe(1);
    expect(result.reviews[0]._id).toEqual(linked._id);
  });

  it('removes Customer references and recalculates both ratings on deletion', async () => {
    const f = fixture();
    const linked = await f.service.create(
      { product_id: String(f.product._id), rating: 5, comment: 'Linked' },
      { kind: 'customer', uid: 'uid' },
    );
    await f.service.create({
      product_id: String(f.product._id),
      customer_name: 'Guest',
      rating: 1,
      comment: 'Guest',
    });
    await f.service.remove(String(linked._id), { kind: 'admin' });
    expect(f.customer.reviews).toHaveLength(0);
    expect(f.customer.rating).toBe(0);
    expect(f.product.rating).toBe(0);
  });

  it('lets an administrator delete an unlinked guest review', async () => {
    const f = fixture();
    const review = await f.service.create({
      product_id: String(f.product._id),
      customer_name: 'Guest',
      rating: 1,
      comment: 'Guest',
    });
    await f.service.remove(String(review._id), { kind: 'admin' });
    expect(f.rows).toHaveLength(0);
    expect(f.product.review_id).toHaveLength(0);
    expect(f.product.rating).toBe(0);
  });

  it('lets an administrator edit a guest review without changing its name', async () => {
    const f = fixture();
    const review = await f.service.create({
      product_id: String(f.product._id),
      customer_name: 'Guest',
      rating: 1,
      comment: 'First',
    });
    const updated = await f.service.update(
      String(review._id),
      { rating: 4, comment: 'Revised' },
      { kind: 'admin' },
    );
    expect(updated.customer_name).toBe('Guest');
    expect(updated.comment).toBe('Revised');
    expect(f.product.rating).toBe(0);
  });

  it('counts approved reviews only, and recalculates moderation and edits', async () => {
    const f = fixture();
    const first = await f.service.create(
      { product_id: String(f.product._id), rating: 5, comment: 'Linked' },
      { kind: 'customer', uid: 'uid' },
    );
    const second = await f.service.create({
      product_id: String(f.product._id),
      customer_name: 'Guest',
      rating: 2,
      comment: 'Guest',
    });
    expect(f.product.rating).toBe(0);
    await f.service.moderate(String(first._id), 'approved', { kind: 'admin' });
    expect(f.product.rating).toBe(5);
    await f.service.moderate(String(second._id), 'approved', { kind: 'admin' });
    expect(f.product.rating).toBe(3.5);
    expect(f.customer.rating).toBe(5);
    await f.service.update(String(first._id), { rating: 4 }, { kind: 'admin' });
    expect(f.product.rating).toBe(3);
    await f.service.moderate(String(first._id), 'rejected', { kind: 'admin' });
    expect(f.product.rating).toBe(2);
    await f.service.remove(String(second._id), { kind: 'admin' });
    expect(f.product.rating).toBe(0);
    expect(f.product.review_id).toEqual([first._id]);
  });
});
