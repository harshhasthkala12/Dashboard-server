# API Reference

## Conventions

- There is no global route prefix. Routes below are relative to the server origin.
- Swagger UI is at `/api/docs`.
- Unless marked public, send `Authorization: Bearer <JWT>`. Obtain the token from `POST /auth/login` as described in [Authentication](./authentication.md).
- JSON requests use `Content-Type: application/json`. Upload endpoints use `multipart/form-data`.
- The global validation pipe transforms supported primitives, strips nothing silently, and returns 400 for unknown fields because `forbidNonWhitelisted` is enabled.
- Product and Hamper success/error envelopes differ from the rest of the API. See [Error handling](./error-handling.md).
- Exact schema persistence is in [Database schema](./database-schema.md); validator-by-validator details are in [Validation](./validation.md).

## Route summary

| Method | Route | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/` | No | Return `Hello World!` |
| POST | `/auth/login` | Issuer secret | Issue JWT |
| GET | `/auth/me` | JWT | Return validated JWT identity |
| GET | `/products` | JWT | List/filter Products |
| POST | `/products` | JWT | Create Product |
| POST | `/products/images` | JWT | Upload Product images |
| GET | `/products/stats` | JWT | Product counts |
| DELETE | `/products/images` | JWT | Delete Product Firebase object |
| GET | `/products/:id` | JWT | Product by Mongo ObjectId |
| PATCH | `/products/:id` | JWT | Partial Product update |
| DELETE | `/products/:id` | JWT | Delete Product document |
| GET | `/categories` | JWT | List Categories with Product counts |
| GET | `/categories/count` | JWT | Category count |
| GET | `/categories/parents` | JWT | Non-zero-level Categories with children |
| GET | `/categories/:id` | JWT | Category by ObjectId |
| POST | `/categories` | JWT | Create Category |
| PATCH | `/categories/:id` | JWT | Partial Category update |
| POST | `/categories/image/:id` | JWT | Upload/set Category image |
| DELETE | `/categories/:id` | JWT | Delete Category |
| POST | `/orders/manual` | JWT | Create manual/offline Order |
| GET | `/orders` | JWT | List/filter Orders |
| GET | `/orders/count` | JWT | Order count |
| GET | `/orders/:orderNumber` | JWT | Order by business number |
| PATCH | `/orders/:orderNumber/status` | JWT | Update Order/payment status |
| DELETE | `/orders/by-customer` | JWT | Delete exact-name Orders |
| DELETE | `/orders/:orderNumber` | JWT | Delete one Order |
| POST | `/discounts` | JWT | Create Discount |
| GET | `/discounts` | JWT | List/filter Discounts |
| GET | `/discounts/:discountId` | JWT | Discount by generated ID |
| PATCH | `/discounts/:discountId` | JWT | Edit Discount |
| PATCH | `/discounts/:discountId/stop` | JWT | Stop Discount |
| PATCH | `/discounts/:discountId/resume` | JWT | Resume/recalculate Discount |
| DELETE | `/discounts/:discountId` | JWT | Delete Discount |
| GET | `/admin/customers` | JWT | List Customers/wishlists |
| GET | `/admin/customers/:customerId/wishlist` | JWT | Customer and populated Wishlist |
| POST | `/admin/hampers` | JWT | Create Hamper |
| GET | `/admin/hampers` | JWT | List/filter Hampers |
| GET | `/admin/hampers/:id` | JWT | Hamper detail |
| PATCH | `/admin/hampers/:id` | JWT | Partial Hamper update |
| DELETE | `/admin/hampers/:id` | JWT | Delete Hamper |

## Root

### GET `/`

| Field | Description |
| --- | --- |
| Method / route | `GET /` |
| Authentication | None |
| Body/query/path/required headers | None |
| Response | 200 text response containing `Hello World!` (Nest sends the returned string) |
| Errors | Only unhandled framework/runtime errors; no route-specific exception logic |

This is a static root response, not a database/Firebase health probe.

## Auth

### POST `/auth/login`

| Field | Description |
| --- | --- |
| Authentication | No bearer token. Requires the trusted issuer header. |
| Headers | `X-Auth-Issuer-Secret: <AUTH_ISSUER_SECRET>` |
| Body | `LoginDto`: `{ "email": string }`; email is trimmed, lowercased, and email-validated |
| Response | 200 `{ "token": "<JWT>" }` |
| Errors | 400 invalid/missing email or extra body field; 403 missing/wrong issuer secret |

The signed payload has `sub` and `email`, both set to the normalized email. No account lookup occurs.

### GET `/auth/me`

| Field | Description |
| --- | --- |
| Authentication | JWT required |
| Headers | `Authorization: Bearer <JWT>` |
| Body/query/path | None |
| Response | 200 `{ "_id": <email>, "email": <email>, "isVerified": true }` |
| Errors | 401 missing, invalid, or expired JWT |

## Products

All Product routes use `JwtAuthGuard`, `ProductExceptionFilter`, and Product success/error envelopes.

### GET `/products`

| Field | Description |
| --- | --- |
| Authentication | JWT required |
| Query DTO | `ProductQueryDto` |
| Query fields | `page` integer 1+, default 1; `limit` integer 1–100, default 20; `search` string max 200; `category` Mongo ObjectId; `status` `draft|active|inactive|archived`; `isAvailable` and `isFeatured` literal `true|false`; `minPrice`/`maxPrice` non-negative numbers; `sortBy` `createdAt|pricing|name`, default `createdAt`; `sortOrder` `asc|desc`, default `desc` |
| Response | 200 Product envelope containing `{ products, pagination: { page, limit, total, totalPages } }` |
| Errors | 400 validation errors or `minPrice cannot exceed maxPrice`; 401 JWT; 500 unknown error |

Search is a case-insensitive escaped regular expression across `name`, `slug`, `productId`, and `variants.sku`. Filters combine with AND (search alternatives use OR). Price filters use base `pricing`. The list does not populate Category.

### POST `/products`

| Field | Description |
| --- | --- |
| Authentication | JWT required |
| Body DTO | `CreateProductDto` |
| Response | 201 Product envelope containing the created Product document |
| Errors | 400 DTO/schema/casting errors; 401 JWT; 409 duplicate Product ID, slug, or Variant SKU (message says slug or SKU); 500 unknown error |

Body fields:

| Field | Type | Required | Rules/default source |
| --- | --- | --- | --- |
| `productId` | string | No | Exactly 10 alphanumeric characters; schema generates one when omitted |
| `name` | string | Yes | Schema trims; max 200 |
| `slug` | string | Yes | Schema trims/lowercases; max 220; unique |
| `shortDescription` | string | No | Schema trims; max 500 |
| `longDescription` | string | No | Schema trims |
| `category` | Mongo ObjectId string | Yes | Reference is stored; this service does not verify Category existence |
| `images` | `ProductImageDto[]` | No | Each: required string `url`; optional string `altText`; optional integer `position >= 0` (schema default 0) |
| `variants` | `ProductVariantDto[]` | No | Each: required string `sku`, `name`; optional object `attributes`, number `price >= 0`, string `imageUrl`, MongoId `stockReference`, boolean `isActive` |
| `attributes` | `ProductAttributeDto[]` | No | Each: string `name`, string array `values` |
| `customization` | object | No | Optional booleans `text`, `images`, `spotifyLink`; schema defaults each false |
| `pricing` | number | Yes | `>= 0` |
| `stockReference` | Mongo ObjectId string | No | Reference to unimplemented `Inventory` model; selected out by default |
| `seo` | object | No | Optional strings `title`, `description`, `canonicalUrl`; optional string array `keywords`; schema title max 70, description max 170 |
| `status` | string | No | `draft|active|inactive|archived`; schema default `draft` |
| `tags` | string[] | No | Schema default `[]` |
| `ratings` | object | No | Optional `average` number 0–5 and object `distribution`; schema defaults average 0/map empty |
| `reviewCount` | integer | No | `>= 0`, schema default 0 |
| `isAvailable` | boolean | No | Schema default true |
| `isFeatured` | boolean | No | Schema default false |

The usual image workflow uploads objects first with a caller-generated `productId`, then supplies returned URLs here. Creating a Product does not itself upload files.

### POST `/products/images`

| Field | Description |
| --- | --- |
| Authentication | JWT required |
| Content type | `multipart/form-data` |
| Form fields | `productId`: exactly 10 alphanumeric characters; `images`: one or more files under this repeated field, maximum 20 files |
| File rules | Each file max 10 MiB; extension and MIME must both be JPG/JPEG, PNG, GIF, or WEBP |
| Response | 201 Product envelope containing `{ images: [{ url, path }] }` |
| Errors | 400 invalid ID, absent files, invalid type/size/filename; 401 JWT; 409 same filename already exists beneath Product ID; 500 storage/unknown error |

Each object is written to `product_images/{productId}/{originalFilename}`. The endpoint does not require that a Product document already exist.

### GET `/products/stats`

| Field | Description |
| --- | --- |
| Authentication | JWT required |
| Inputs | None |
| Response | 200 Product envelope containing `{ totalProducts, activeProducts }` |
| Errors | 401 JWT; 500 database/unknown error |

`activeProducts` counts documents whose `status` equals `active`; availability is not part of this count.

### DELETE `/products/images`

| Field | Description |
| --- | --- |
| Authentication | JWT required |
| Body DTO | `DeleteProductImageDto`: `{ "path": "product_images/<10-char-productId>/<filename>" }` |
| Response | 200 Product envelope containing `{ message: "Image deleted successfully", path }` |
| Errors | 400 invalid path/traversal/trailing slash; 401 JWT; 404 Firebase object missing; 500 storage/unknown error |

This deletes only the exact object. It does not modify a Product `images` array.

### GET `/products/:id`

| Field | Description |
| --- | --- |
| Authentication | JWT required |
| Path | `id`: Product MongoDB ObjectId |
| Response | 200 Product envelope containing a lean Product document |
| Errors | 400 invalid ObjectId; 401 JWT; 404 Product missing; 500 unknown error |

### PATCH `/products/:id`

| Field | Description |
| --- | --- |
| Authentication | JWT required |
| Path | `id`: Product MongoDB ObjectId |
| Body DTO | `UpdateProductDto`: every `CreateProductDto` field is optional; unknown fields rejected |
| Response | 200 Product envelope containing the updated Product |
| Errors | 400 invalid ID/body/schema data; 401 JWT; 404 Product missing; 409 duplicate unique field; 500 unknown error |

The supplied `images` array is persisted as a replacement. Firebase files are neither uploaded nor deleted by this route.

### DELETE `/products/:id`

| Field | Description |
| --- | --- |
| Authentication | JWT required |
| Path | `id`: Product MongoDB ObjectId |
| Response | 200 Product envelope containing the deleted lean Product |
| Errors | 400 invalid ObjectId; 401 JWT; 404 Product missing; 500 unknown error |

Firebase objects and Product references in Wishlists/Hampers are not cleaned up by this operation.

## Categories

All Category routes are JWT guarded and use Nest's default response/error handling.

### GET `/categories`

| Field | Description |
| --- | --- |
| Inputs | No query/body/path; JWT header required |
| Response | 200 array of Categories with `productCount` added |
| Errors | 401 JWT; 500 database error |

The service fetches all Categories and performs one aggregation over Products grouped by `category`. Counts include all Product statuses/availability states.

### GET `/categories/count`

| Field | Description |
| --- | --- |
| Inputs | JWT only |
| Response | 200 `{ "count": number }` from `countDocuments()` |
| Errors | 401 JWT; 500 database error |

### GET `/categories/parents`

| Field | Description |
| --- | --- |
| Inputs | JWT only |
| Response | 200 Categories satisfying `level != 0`, with one populated `children` level (`name slug level image isActive`) |
| Errors | 401 JWT; 500 database error |

Despite the route name, the implemented predicate is non-zero level, not `parent == null`. Grandchildren are not populated and Product counts are not added.

### GET `/categories/:id`

| Field | Description |
| --- | --- |
| Path | `id`: Category MongoDB ObjectId |
| Response | 200 selected Category fields plus current `productCount` |
| Errors | 400 invalid ObjectId; 401 JWT; 404 Category missing |

### POST `/categories`

| Field | Description |
| --- | --- |
| Body DTO | `CreateCategoryDto` |
| Response | 201 created Category plus `productCount`; because Category version keys are enabled, the create result can include `__v` |
| Errors | 400 DTO/cast/schema errors; 401 JWT; 409 duplicate slug |

Body fields:

| Field | Type | Required | Rules/default |
| --- | --- | --- | --- |
| `name` | string | Yes | Schema trims |
| `slug` | string | Yes | Schema trims/lowercases; unique |
| `description` | string | No | Schema trims |
| `seo` | object | No | Optional string `title`, string `description`, string[] `keywords` |
| `parent` | Mongo ObjectId string or null | No | Schema default null |
| `children` | Mongo ObjectId string[] | No | Default empty; converted to ObjectIds |
| `level` | integer | No | `>= 0`, schema default 0; caller-supplied, not calculated |
| `isActive` | boolean | No | Schema default true |

If `parent` is present, the new ID is added to that document's `children`. Supplied children have their `parent` set to the new Category. Referenced existence/cycles are not validated.

### PATCH `/categories/:id`

| Field | Description |
| --- | --- |
| Path | `id`: Category ObjectId |
| Body DTO | `UpdateCategoryDto`: every create field optional |
| Response | 200 updated selected Category fields plus `productCount` |
| Errors | 400 invalid ID/body/cast; 401 JWT; 404 Category missing; 409 duplicate slug |

Parent changes pull/add this Category from/to parent child arrays. Supplied children replace the array; removed children get `parent: null`, added children get the current Category as parent. Image cannot be set because it is not a DTO field.

### POST `/categories/image/:id`

| Field | Description |
| --- | --- |
| Path | `id`: existing Category ObjectId |
| Content type | `multipart/form-data` |
| Form field | `image`: one JPG/JPEG/PNG/GIF/WEBP file, maximum 10 MiB |
| Response | 201 `{ message: "Category image uploaded successfully", image: { url } }` |
| Errors | 400 invalid ID, absent/invalid file or filename; 401 JWT; 404 Category missing; 409 same object filename already exists; 500 Firebase/Mongo error |

The object is stored at `category_images/{categoryId}/{originalFilename}`. MongoDB stores only the download URL.

### DELETE `/categories/:id`

| Field | Description |
| --- | --- |
| Path | `id`: Category ObjectId |
| Response | 200 deleted selected Category fields plus current Product count |
| Errors | 400 invalid ID; 401 JWT; 404 Category missing |

Direct child Categories whose `parent` equals the deleted ID are set to null. The implementation does not delete/reassign Products, delete the Firebase image, or remove the ID from its former parent's `children` array.

## Orders

Every Order route is JWT guarded. There is no customer/public route in this server.

### POST `/orders/manual`

| Field | Description |
| --- | --- |
| Authentication | JWT required |
| Body DTO | `CreateManualOrderDto` |
| Response | 201 created Order with private hash/fingerprint fields projected out |
| Errors | 400 DTO, pricing, discount, payment, or date rule failure; 401 JWT; 503 order-number collision retries exhausted; 500 other database errors |

Top-level body:

| Field | Required | Shape |
| --- | --- | --- |
| `customer` | Yes | `{ customerName: non-empty trimmed string, guestPhone: non-empty string, guestEmail?: email }` |
| `items` | Yes | Non-empty array of item inputs described below |
| `pricing` | Yes | `{ subtotal, discount=0, shippingFee=0, grandTotal, currency='INR' }`; amounts non-negative with max two decimals; currency must equal `INR` |
| `appliedDiscount` | No | `{ discountId, title, discountMode: FLAT|UPTO, discountType: AMOUNT|PERCENTAGE, value >= 1 }`; percentage max 100 |
| `shipping` | Yes | Address object |
| `billing` | Yes | Address object |
| `payment` | Yes | Payment object |
| `status` | No | Order status enum, default `pending` |

Address object fields: required non-empty strings `fullName`, `phone`, `addressLine1`, `city`, `state`, `postalCode`, `country`; optional email-format `email`; optional strings `addressLine2`, `landmark`.

Preferred item shape:

```json
{
  "variantSnapshot": {
    "sku": "HHK-000001",
    "name": "Blue / Medium",
    "price": 999,
    "attributes": {},
    "imageUrl": "optional"
  },
  "quantity": 1,
  "subtotal": 999
}
```

`sku`/`name` are non-empty; `price` is non-negative with at most two decimals; `attributes` is required by the nested DTO but defaults to `{}` when transformed; `imageUrl` is optional. Quantity is integer 1+.

Legacy item input is accepted when `variantSnapshot` is absent: MongoId `productId`, non-empty `name`, numeric `unitPrice` are then required; optional `variantId`, `slug`, `imageUrl`, and `attributes` are accepted. New storage always contains only `variantSnapshot`, `quantity`, and `subtotal`; it does not retain Product/Variant references.

Payment fields:

| Field | Required | Rules |
| --- | --- | --- |
| `method` | Yes | `cod|online|partial_cod|upi` |
| `status` | Yes | `pending|paid|failed|refunded` |
| `onlineAmount`, `codAmount` | Conditional | Optional for COD/online/UPI but if supplied must match calculated split; both required, positive, and sum to total for partial COD |
| `merchantOrderId` | No | Non-empty string; defaults to generated order number |
| `paidAt` | No | ISO date; allowed only for paid/refunded; paid without it uses creation time |
| `transactionId` | No | String |

The service validates monetary equality in integer paise: each item subtotal, pricing subtotal, grand total, applied discount, and payment split. See [Workflows](./workflows.md).

### GET `/orders`

| Field | Description |
| --- | --- |
| Query DTO | `AdminOrderQueryDto` |
| Query fields | `page` 1+ default 1; `limit` 1–100 default 20; `from`/`to` `YYYY-MM-DD`; `month` `YYYY-MM`; `minPrice`/`maxPrice` non-negative; `status`; `paymentMethod`; `paymentStatus`; `search` string max 200; `sortBy` `createdAt|pricing.grandTotal` default `createdAt`; `sortOrder` `asc|desc` default `desc` |
| Response | 200 `{ orders, pagination }`; private fields omitted and legacy item/payment fields normalized for reading |
| Errors | 400 invalid queries, month combined with from/to, inverted date/price ranges, invalid calendar date/month; 401 JWT |

`from` and `to` are inclusive UTC calendar days (`to` becomes an exclusive next-day bound). `month` uses half-open UTC month bounds. Search is escaped case-insensitive regex across order number, customer name, guest email, and guest phone.

### GET `/orders/count`

| Field | Description |
| --- | --- |
| Inputs | JWT only; no filters |
| Response | 200 `{ "count": number }` |
| Errors | 401 JWT; 500 database error |

### GET `/orders/:orderNumber`

| Field | Description |
| --- | --- |
| Path | Exact `orderNumber` string; no syntactic DTO validation |
| Response | 200 complete Order except private hashes/fingerprint; legacy values normalized |
| Errors | 401 JWT; 404 no exact match |

### PATCH `/orders/:orderNumber/status`

| Field | Description |
| --- | --- |
| Path | Exact `orderNumber` |
| Body DTO | `UpdateOrderStatusDto`: optional `status` Order enum, optional `paymentStatus` Payment enum; at least one enforced by service |
| Response | 200 updated Order without private fields |
| Errors | 400 empty body, invalid enum, or unknown field; 401 JWT; 404 Order missing |

Any enum status may be set from any current status; no transition matrix is implemented. A changed Order status is appended to `timeline` only when it differs from both stored `status` and the latest timeline status. Payment-only changes do not alter the timeline. Marking paid initializes `payment.paidAt` only if absent; refund/other status changes do not clear or overwrite it.

### DELETE `/orders/by-customer`

| Field | Description |
| --- | --- |
| Body DTO | `{ "customerName": non-empty string }`; transformed by trimming |
| Matching | Exact, case-sensitive `customer.customerName` equality after request trim |
| Response | 200 `{ "deletedCount": number }`; zero is valid |
| Errors | 400 invalid/unknown body fields; 401 JWT; 500 database error |

This route is declared before `DELETE /orders/:orderNumber`, so `by-customer` is not treated as an order number.

### DELETE `/orders/:orderNumber`

| Field | Description |
| --- | --- |
| Path | Exact `orderNumber` |
| Response | 200 `{ "deleted": true, "orderNumber": <input> }` |
| Errors | 401 JWT; 404 Order missing |

## Discounts

Every Discount route is JWT guarded and returns direct native MongoDB-style documents.

### POST `/discounts`

| Field | Description |
| --- | --- |
| Body DTO | `CreateDiscountDto` |
| Body fields | `title`: trimmed non-empty string; `discountMode`: `FLAT|UPTO`; `discountType`: `AMOUNT|PERCENTAGE`; `value`: number >=1 (percentage <=100); `startAt`, `endAt`: strict ISO date strings with end after start |
| Response | 201 created Discount with generated `DISC-NNNN` ID and current derived status |
| Errors | 400 validation/date/value errors; 401 JWT; 503 sequence limit or 10 duplicate-ID retries exhausted; 500 other database errors |

Creation looks up the numerically greatest `DISC-<4+ digits>` ID, increments it, and retries duplicate-key collisions up to ten times.

### GET `/discounts`

| Field | Description |
| --- | --- |
| Query fields | `page` 1+ default 1; `limit` 1–100 default 20; `search` title string max 200; `status` `ACTIVE|STOPPED|EXPIRED|SCHEDULED`; `sortBy` `createdAt|startAt`, default `createdAt`; `sortOrder` `asc|desc`, default `desc` |
| Response | 200 `{ discounts, pagination }`; each returned status is recalculated at one request-time `now` |
| Errors | 400 invalid query/unknown field; 401 JWT |

Search is escaped case-insensitive title regex. Status filtering translates dates into Mongo predicates; `STOPPED` matches stored stopped status, while other statuses exclude it. Endpoints treat both start and end instants as active boundaries.

### GET `/discounts/:discountId`

| Field | Description |
| --- | --- |
| Path | Exact generated ID such as `DISC-0001` (no path validator) |
| Response | 200 Discount with current status recalculated |
| Errors | 401 JWT; 404 Discount missing |

### PATCH `/discounts/:discountId`

| Field | Description |
| --- | --- |
| Body DTO | `UpdateDiscountDto`; optional `title`, `discountMode`, `discountType`, `value`, `startAt`, `endAt`; null and unknown/immutable fields rejected |
| Response | 200 updated Discount with derived status |
| Errors | 400 empty update or invalid combination; 401 JWT; 404 missing; 503 changed concurrently for ten retries |

The service validates partial updates against stored complementary values and conditionally updates only if the values used during validation remain unchanged. It does not write a recalculated status during normal edit, so a stored `STOPPED` remains stopped.

### PATCH `/discounts/:discountId/stop`

| Field | Description |
| --- | --- |
| Body/query | None |
| Response | 200 Discount with stored/returned status `STOPPED` |
| Errors | 401 JWT; 404 missing |

### PATCH `/discounts/:discountId/resume`

| Field | Description |
| --- | --- |
| Body/query | None |
| Response | 200 Discount whose stored status becomes `SCHEDULED`, `EXPIRED`, or `ACTIVE` according to current time |
| Errors | 401 JWT; 404 missing |

Resume uses one atomic update pipeline with start/end comparisons.

### DELETE `/discounts/:discountId`

| Field | Description |
| --- | --- |
| Path | Exact `discountId` |
| Response | 200 `{ "deleted": true, "discountId": <input> }` |
| Errors | 401 JWT; 404 missing |

## Customers and Wishlists

These routes are read-only and JWT guarded.

### GET `/admin/customers`

| Field | Description |
| --- | --- |
| Query/body/path | None |
| Response | 200 array sorted by Customer `createdAt` descending |
| Errors | 401 JWT; 500 database/population error |

Each item contains `_id`, `name`, `phone`, `createdAt`, `updatedAt`, `ordersCount`, `wishlistCount`, and `wishlist`. `ordersCount` is the length of the Customer's stored `orders` reference array. Wishlist Products are populated with only `_id productId name category images pricing status isAvailable isFeatured`. Customers without a Wishlist receive an empty array/count.

### GET `/admin/customers/:customerId/wishlist`

| Field | Description |
| --- | --- |
| Path | `customerId`: MongoDB ObjectId |
| Response | 200 `{ customer: { _id, name, phone }, products: [...] }` using the same Product projection |
| Errors | 400 invalid ObjectId; 401 JWT; 404 Customer missing |

A valid Customer without a Wishlist returns `products: []`. The route does not create a Wishlist.

## Hampers

All Hamper routes use JWT, `HamperExceptionFilter`, and Hamper envelopes.

### POST `/admin/hampers`

| Field | Description |
| --- | --- |
| Body DTO | `CreateHamperDto` |
| Response | 201 Hamper envelope containing mapped detail; stored Product references are populated and returned under `items` |
| Errors | 400 validation/invalid or missing Product/schema error; 401 JWT; 409 slug or Hamper ID duplicate; 500 unknown error |

Body fields:

| Field | Type | Required | Rules/default |
| --- | --- | --- | --- |
| `hamperId` | string | No | Exactly 10 alphanumeric; generated when omitted |
| `name` | string | Yes | Max 200; schema trims |
| `slug` | string | Yes | Max 220; schema lowercases; unique |
| `shortDescription` | string | No | Max 500 |
| `longDescription` | string | No | — |
| `images` | array | No | Max 20; each has required string `url`, optional `altText`, optional integer `position >= 0` |
| `products` | array | Yes | At least one `{ product: Product ObjectId, quantity: integer >=1, customization?: { text?, images?, spotifyLink? } }` |
| `pricing` | number | Yes | Finite, `>= 0` |
| `tags` | string[] | No | Max 20 |
| `status` | string | No | `draft|active|inactive|archived`, default draft |
| `isAvailable` | boolean | No | Default true |
| `isFeatured` | boolean | No | Default false |

The service verifies that every distinct referenced Product ObjectId exists. It does not require Products to be active/available and does not derive Hamper pricing from Product prices.

### GET `/admin/hampers`

| Field | Description |
| --- | --- |
| Query fields | `page` 1+ default 1; `limit` 1–100 default 20; `search` max 200; `status` Hamper status; boolean `isAvailable`, `isFeatured`; `sortBy` `createdAt|pricing|name` default `createdAt`; `sortOrder` `asc|desc` default `desc` |
| Response | 200 Hamper envelope containing `{ hampers: HamperSummaryDto[], pagination }` |
| Errors | 400 invalid/unknown query; 401 JWT; 500 unknown error |

Search is escaped case-insensitive regex across `name`, `slug`, and `hamperId`. Summary results do not contain Product items or `longDescription`.

### GET `/admin/hampers/:id`

| Field | Description |
| --- | --- |
| Path | `id`: Hamper Mongo ObjectId |
| Response | 200 Hamper envelope containing `HamperDetailDto`; stored `products` becomes response `items` with populated Product projections |
| Errors | 400 invalid ID; 401 JWT; 404 missing; 500 unknown error |

Each populated Product contains `_id`, `productId`, `name`, `images`, `pricing`, `status`, and `isAvailable`; item quantity/customization remains alongside it.

### PATCH `/admin/hampers/:id`

| Field | Description |
| --- | --- |
| Path | `id`: Hamper ObjectId |
| Body DTO | `UpdateHamperDto`: every create field optional |
| Response | 200 Hamper envelope containing re-read/populated detail |
| Errors | 400 invalid ID/body/Product refs/schema; 401 JWT; 404 missing; 409 duplicate ID/slug; 500 unknown error |

If `products` is supplied, all distinct Product IDs are revalidated. Setting `status: "active"` is the implemented activation mechanism.

### DELETE `/admin/hampers/:id`

| Field | Description |
| --- | --- |
| Path | `id`: Hamper ObjectId |
| Response | 200 Hamper envelope containing the deleted lean stored document (uses `products`, not mapped `items`) |
| Errors | 400 invalid ID; 401 JWT; 404 missing; 500 unknown error |

Product documents and image URLs/objects are not deleted.

## APIs that are not present

To prevent accidental reliance on non-existent behavior:

- No `/auth/send-otp`, `/auth/verify-otp`, refresh, logout, roles, or admin-management route.
- No public Product/Category/Hamper route; all are guarded here.
- No `/products/featured`; use the list filter.
- No Category-specific Product route; use `/products?category=<ObjectId>`.
- No guest/authenticated customer order creation, order access-token lookup, order confirmation, idempotency-header handling, or customer Order history route.
- No Wishlist mutation route.
- No Hamper product-search, activation-specific, or image upload/delete route.
