# Reviews

`reviews` documents contain `product_id`, a required trimmed `customer_name` (1–200 characters), integer `rating` (1–5), required `comment` (1–5000 characters), optional `images` (`{ url, altText? }`), and timestamps. A review never stores a Customer reference. Products store `review_id: ObjectId[]` and scalar `rating`; Customers store `reviews: ObjectId[]` and scalar `rating`. Product ratings average every review for the product. Customer ratings average only the reviews referenced by `Customer.reviews`. Both averages use one decimal place and become `0` when empty.

All write operations that affect multiple documents run in a MongoDB transaction. The deployment requires a replica set or another MongoDB topology that supports transactions. The `reviews` collection retains `autoCreate: false` and `autoIndex: false`.

## Endpoints

| Method | Path | Access | Request |
| --- | --- | --- | --- |
| POST | `/reviews` | Public guest or Firebase customer | `product_id`, `rating`, `comment`, optional `images`; guests also supply `customer_name` |
| POST | `/reviews/admin` | Dashboard administrator JWT | Same fields, with optional `customer_id` association input |
| GET | `/reviews/admin` | Dashboard administrator JWT | `page`, `limit`, optional `product_id`, `customer_name` search |
| GET | `/reviews/product/:productId` | Public | `page`, `limit`, `sort=newest\|highest` |
| GET | `/reviews/customer/:customerId` | Matching Firebase customer | `page`, `limit` |
| GET | `/reviews/:reviewId` | Public | None |
| PUT | `/reviews/:reviewId` | Linked review owner or dashboard administrator | Optional `rating`, `comment`, `images` |
| DELETE | `/reviews/:reviewId` | Linked review owner or dashboard administrator | None |
| POST | `/reviews/images` | Firebase customer or dashboard administrator | Multipart `images`, up to five JPG, PNG, GIF, or WEBP files of 10 MB each |

The admin create request may use `customer_id` to link a review to an existing Customer. The Customer's current name is captured in the review, and the new ID is added to `Customer.reviews`. If omitted, the review is unlinked. A Firebase customer submission resolves `firebaseUid` from the verified token and captures the Customer's current name. A public guest submission requires `customer_name` and does not create or update a Customer. Guest POST requests are limited to five per IP per hour per server process. The dashboard JWT is never accepted as a customer identity.

Creation and update responses return a review with `_id`, `product_id`, `customer_name`, `rating`, `comment`, `images`, `createdAt`, and `updatedAt`. Listing responses use `{ "reviews": [...], "total": number, "pagination": { "page": number, "limit": number, "total": number, "totalPages": number } }`. The admin and customer listings populate `product_id` with `_id`, `productId`, `name`, and `slug`. Product listings return `product_id` as an ID and include `customer_name` directly. Delete returns `{ "deleted": true, "reviewId": "..." }`. Image upload returns `{ "images": [{ "url": "https://...", "path": "review_images/..." }] }`.

## Manual database migration

Before deploying writes, back up the database. Drop the old unique `{ product_id: 1, customer_id: 1 }` index and the old `{ customer_id: 1, createdAt: -1 }` index from `reviews`. Create the collection if it does not exist, then create `{ product_id: 1, createdAt: -1 }` and `{ product_id: 1, rating: -1 }` indexes. The application does not create these indexes automatically.

For existing reviews, copy the linked Customer's current `name` into `customer_name`; supply a name for any review whose Customer is missing. Copy each Customer's legacy review ID array into `reviews`, then remove the legacy field from Customers. Remove the Customer reference from Review documents after the Customer arrays have been populated. Rebuild each Product's `review_id` array and each Customer's `reviews` array from valid Review IDs, and recompute ratings with the rules above. Remove any old Product rating object or stored review count. Do this in a controlled migration before deploying the new schema; do not erase the Customer association before copying it into `Customer.reviews`.
