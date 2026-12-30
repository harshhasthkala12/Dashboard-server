# Product reviews API

The `reviews` collection stores one review per Product and Customer pair. Each review has ObjectId references `product_id` and `customer_id`, an integer `rating` from 1 to 5, a required `comment`, optional `images` (`{url, altText?}`), and `createdAt` and `updatedAt` timestamps. The unique compound index prevents duplicate submissions. Product and Customer indexes support pagination and rating queries.

Products and Customers have `review_id: ObjectId[]` and `rating: number`, both defaulting to `[]` and `0`. Review writes update both reference arrays and calculate each average from all review documents in the same MongoDB transaction. Averages are rounded to one decimal; no reviews gives `0`.

All IDs below are MongoDB ObjectIds. Customer writes require `Authorization: Bearer <Firebase ID token>`. The Firebase UID is resolved to the existing Customer record; clients cannot supply `customer_id`. Administrator deletion accepts the existing dashboard JWT. Public reads require no token. Private Customer fields are never populated into public review responses.

## Endpoints

| Method | Path | Authorization | Body or query |
| --- | --- | --- | --- |
| POST | `/reviews` | Customer | `{ "product_id": "507f1f77bcf86cd799439011", "rating": 5, "comment": "Well made", "images": [{ "url": "https://example.com/photo.jpg" }] }` |
| POST | `/reviews/images` | Customer | Multipart `images` files, up to 5 images and 10 MB each; JPG, PNG, GIF, WEBP |
| GET | `/reviews/product/:productId` | Public | `?page=1&limit=20&sort=newest` or `sort=highest` |
| GET | `/reviews/:reviewId` | Public | None |
| PUT | `/reviews/:reviewId` | Review owner | Any of `rating`, `comment`, `images`; product and customer cannot change |
| DELETE | `/reviews/:reviewId` | Review owner or admin | None |
| GET | `/reviews/customer/:customerId` | Same customer | `?page=1&limit=20` |

`POST /reviews` and `PUT /reviews/:reviewId` return the review:

```json
{
  "_id": "507f1f77bcf86cd799439013",
  "product_id": "507f1f77bcf86cd799439011",
  "customer_id": "507f1f77bcf86cd799439012",
  "rating": 5,
  "comment": "Well made",
  "images": [],
  "createdAt": "2026-12-30T10:00:00.000Z",
  "updatedAt": "2026-12-30T10:00:00.000Z"
}
```

`POST /reviews/images` returns `{ "images": [{ "url": "https://...", "path": "review_images/..." }] }`. Use each returned URL in the review `images` array. Image upload is separate from review creation; unused uploaded files require manual storage cleanup. `GET /reviews/product/:productId` and the private customer listing return:

```json
{
  "reviews": [{
    "_id": "507f1f77bcf86cd799439013",
    "product_id": "507f1f77bcf86cd799439011",
    "customer_id": { "_id": "507f1f77bcf86cd799439012", "name": "Asha" },
    "rating": 5,
    "comment": "Well made",
    "images": [],
    "createdAt": "2026-12-30T10:00:00.000Z",
    "updatedAt": "2026-12-30T10:00:00.000Z"
  }],
  "total": 1,
  "pagination": { "page": 1, "limit": 20, "total": 1, "totalPages": 1 }
}
```

`GET /reviews/:reviewId` returns one review with `customer_id: {_id, name}` and `product_id: {_id, productId, name, slug}`. The private customer listing populates only the product summary and leaves `customer_id` as an ID. `DELETE` returns `{ "deleted": true, "reviewId": "507f1f77bcf86cd799439013" }`.

For `PUT /reviews/:reviewId`, an example request is `{ "rating": 4, "comment": "Still lovely after a week" }`; the response uses the same review shape as the POST response above with the changed fields. A `GET /reviews/:reviewId` example response is:

```json
{
  "_id": "507f1f77bcf86cd799439013",
  "product_id": { "_id": "507f1f77bcf86cd799439011", "productId": "AbC123xyz0", "name": "Photo Frame", "slug": "photo-frame" },
  "customer_id": { "_id": "507f1f77bcf86cd799439012", "name": "Asha" },
  "rating": 5,
  "comment": "Well made",
  "images": [],
  "createdAt": "2026-12-30T10:00:00.000Z",
  "updatedAt": "2026-12-30T10:00:00.000Z"
}
```

For `GET /reviews/customer/:customerId`, the response has the same `reviews`, `total`, and `pagination` envelope as the product listing; each item has `customer_id` as an ID and `product_id` populated with the product summary shown above. Neither GET endpoint accepts a request body.

## Deployment and manual database work

- Multi-document writes require MongoDB transactions, so the deployment must use a replica set or sharded cluster. A standalone server cannot complete review writes safely. The existing `MONGODB_URI`, Firebase Admin credentials, and dashboard JWT secret are used. Set the optional `CUSTOMER_APP_ORIGINS` to a comma-separated list of storefront origins when browser customers call the API; existing dashboard origins remain allowed.
- Before enabling review writes, manually remove the old Product rating object and stored review count from existing documents; add `review_id: []` and `rating: 0` to Products, and add the same defaults to Customers. If you seed reviews, populate each reference array and calculate averages across all reviews. The backend does not perform a migration.
- Manually create the `reviews` collection and its unique `{ product_id: 1, customer_id: 1 }` index, plus the secondary indexes declared in `ReviewSchema`. Auto creation and auto indexing are disabled for this collection so deploying code alone does not alter the database structure. The unique index must exist before accepting concurrent review submissions.
- Existing product consumers must switch to the scalar `rating` and use `/reviews/product/:productId` for counts and paginated details. Existing Product create/update requests must omit rating data because only review operations own those fields. Existing legacy documents that are not manually updated may lack the new defaults in lean Product responses.
- Review images are stored in the existing Firebase Storage bucket under `review_images/`; the deployed bucket rules and lifecycle should permit these server uploads. This API does not delete stored image objects when a review is deleted.
