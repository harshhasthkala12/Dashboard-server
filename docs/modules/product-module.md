# Product Module Documentation

> Source of truth: the implementation under `src/modules/products`, plus the application bootstrap, JWT guard, Category schema, and Firebase storage services it directly uses. This document describes the repository as it exists; it does not describe planned APIs.

## 1. Overview

The Product module is the authenticated administration API for creating, listing, inspecting, updating, and deleting products, reporting basic product counts, and uploading/deleting product image objects in Firebase Storage. It is registered by `AppModule`, uses the application-wide MongoDB connection, and maps the `Product` Mongoose model to the `products` collection.

There is no public Product controller in this repository. Every route documented here is guarded at controller level by `JwtAuthGuard` and expects a valid, unexpired JWT in `Authorization: Bearer <token>`.

### Architectural relationships

| Component | Actual relationship |
|---|---|
| Auth | `JwtAuthGuard` protects every `/products` route. The JWT strategy reads a bearer token, validates its signature/expiration, and exposes `{ _id, email, isVerified: true }` as the request user. Product handlers do not perform additional role checks. |
| Category | `category` is a required ObjectId with Mongoose `ref: 'Category'`. The Product module validates only ObjectId syntax; it does not check that the category exists, populate it, or enforce category activity. |
| Inventory | Product-level and variant-level `stockReference` fields are optional ObjectId references with `ref: 'Inventory'` and `select: false`. No Inventory module/schema is present in this repository, and Product logic does not validate, populate, or update inventory. |
| Firebase Storage | `FirebaseModule` supplies `StorageService`. Image binaries are stored separately in Firebase; Product documents store caller-supplied image URLs. Uploading/deleting a Firebase object and updating the MongoDB product are separate operations. |
| MongoDB/Mongoose | `ProductsService` accesses the injected Mongoose model directly. There is no Product repository class. |

### Lifecycle status

The exact status values are `draft`, `active`, `inactive`, and `archived`; omission on create defaults to `draft`. The code does **not** implement a transition state machine: create and patch may set any enum value directly, in any order. “Draft → Active → Inactive → Archived” is therefore a conventional lifecycle interpretation, not an enforced sequence. Deletion is a hard MongoDB delete and is distinct from `archived`.

## 2. Folder Structure

```text
src/modules/products/
├── contracts/
│   └── product.contract.ts
├── filters/
│   └── product-exception.filter.ts
├── products.controller.ts
├── products.module.ts
├── product-response.ts
├── product-contract.spec.ts
├── products.service.ts
├── products.service.spec.ts
├── dto/
│   ├── create-product.dto.ts
│   ├── delete-product-image.dto.ts
│   ├── product-query.dto.ts
│   ├── product-query.dto.spec.ts
│   ├── update-product.dto.ts
│   └── upload-product-images.dto.ts
└── schemas/
    └── product.schema.ts
```

| File | Responsibility and interaction | Audience |
|---|---|---|
| `products.module.ts` | Imports `FirebaseModule`, registers `ProductSchema`, and wires the controller and service. It exports nothing. | Internal composition |
| `products.controller.ts` | Declares all HTTP routes, controller-wide JWT protection, Swagger metadata, multipart limits/type filtering, and delegates persistence to `ProductsService` or object operations to `StorageService`. | Admin API |
| `products.service.ts` | Implements MongoDB filters, pagination, counts, ObjectId validation, CRUD, and write-error translation using the Mongoose model directly. | Internal; called by controller |
| `products.service.spec.ts` | Unit tests list defaults, escaped regex search, combined filters/sorting, and inverted price rejection. | Test-only |
| `contracts/product.contract.ts` | Canonical shared interfaces for Product and every nested structure, plus Product response, pagination, error, and uploaded-image types. Schema, DTOs, and responses reference this contract. | Shared internal/API contract |
| `product-response.ts` | Builds the standard `{ success, timestamp, data }` success envelope. | Internal response utility |
| `filters/product-exception.filter.ts` | Maps all Product-route exceptions to the standard error envelope and status-based Product error codes. | Admin API error serialization |
| `product-contract.spec.ts` | Verifies canonical customization naming, schema paths, success envelopes, timestamps, and status-to-error-code mappings. | Test-only |
| `dto/create-product.dto.ts` | Defines and validates create payloads and all nested input DTOs: images, variants, attributes, customization, SEO, and ratings. DTO property types reference the shared contract. | Admin API input; reused by update |
| `dto/update-product.dto.ts` | Uses Swagger `PartialType(CreateProductDto)` so every create field and nested validator is available but top-level fields are optional. | Admin API input |
| `dto/product-query.dto.ts` | Defines list filters, conversions, defaults, sort enums, and pagination validation. | Admin API query input |
| `dto/product-query.dto.spec.ts` | Tests numeric/boolean query transformation and rejection of representative invalid query values. | Test-only |
| `dto/upload-product-images.dto.ts` | Validates the product identifier submitted in multipart upload requests. | Admin API input |
| `dto/delete-product-image.dto.ts` | Validates that a deletion target is below a ten-character product image prefix and rejects traversal syntax. | Admin API input |
| `schemas/product.schema.ts` | Defines the Product collection, embedded schemas, defaults, Mongoose validation, ID generator, enum, and indexes. | Internal persistence model and API output shape |

There are no `repository`, `interfaces`, `validation`, or separate `enums` directories. The service is the data-access layer, validation is in DTO decorators/schema options, and enums/constants live beside their consumers.

## 3. Complete Data Model

MongoDB collection: `products`. Documents use timestamps (`createdAt`, `updatedAt`), omit `__v`, and retain MongoDB `_id`. Embedded objects have `_id: false`.

### Product

| Field | Type | Required by schema | Default | Validation/normalization | Description / reason |
|---|---|---:|---|---|---|
| `_id` | ObjectId | Yes (MongoDB) | Generated by MongoDB | ObjectId | Internal identifier used by GET/PATCH/DELETE `/:id`. |
| `productId` | string | Yes | Random 10-character ID | Unique, sparse, `/^[A-Za-z0-9]{10}$/` | Public/pre-upload identifier and Firebase directory segment. Client may supply it. |
| `name` | string | Yes | — | Trimmed; max 200 | Display name and a search target. |
| `slug` | string | Yes | — | Trimmed, lowercased; max 220; unique index | URL-style identifier, although no get-by-slug endpoint exists. |
| `shortDescription` | string | No | — | Trimmed; max 500 | Concise product copy. |
| `longDescription` | string | No | — | Trimmed | Extended product copy; no length cap in code. |
| `category` | ObjectId (`Category`) | Yes | — | Create DTO requires MongoId syntax | Category association and list filter. Existence is not checked. |
| `images` | `ProductImage[]` | No | `[]` | Nested create validation | Ordered image metadata containing externally stored URLs. |
| `variants` | `ProductVariant[]` | No | `[]` | Nested create validation; indexed SKU | Sellable variations. |
| `attributes` | `ProductAttribute[]` | No | `[]` | Nested create validation | Product-wide dynamic attribute options. |
| `customization` | `ProductCustomization` | No | `{}` then nested defaults | Nested create validation | Enables supported customization input categories. |
| `pricing` | number | Yes | — | Minimum 0 | Base product price and price-filter/sort field. Currency/unit is not defined in code. |
| `stockReference` | ObjectId (`Inventory`) | No | — | MongoId input; `select: false` | Optional inventory link, normally excluded from query results. |
| `seo` | `ProductSeo` | No | `{}` then nested defaults | Nested create validation | Search metadata. |
| `status` | string | Yes | `draft` | One of `draft`, `active`, `inactive`, `archived` | Administrative lifecycle state. |
| `tags` | string[] | No | `[]` | Every input element must be a string | Free-form labels; unused by current search/filter logic. |
| `ratings` | `ProductRating` | No | `{}` then nested defaults | Nested create validation | Aggregate rating data supplied by callers. |
| `reviewCount` | number | No | `0` | Integer, minimum 0 | Total review count; separate from rating distribution. |
| `isAvailable` | boolean | No | `true` | Boolean | Explicit availability filter flag; not derived from inventory. |
| `isFeatured` | boolean | No | `false` | Boolean | Explicit merchandising flag and list filter. |
| `createdAt` | Date | Yes after persistence | Mongoose timestamp | Automatically maintained | Creation time and default list sort field. |
| `updatedAt` | Date | Yes after persistence | Mongoose timestamp | Automatically maintained | Last update time. |

### Images (`images[]`)

| Field | Type | Required | Default | Validation | Meaning |
|---|---|---:|---|---|---|
| `url` | string | Yes | — | DTO: string; schema: trimmed | Firebase download URL (or any caller-supplied string; URL format is not validated). |
| `altText` | string | No | — | String, trimmed | Accessibility/alternate copy. |
| `position` | integer | No in DTO | `0` | Integer, minimum 0 | Intended ordering metadata. The API does not sort the array; consumers must use it. |

There is no `isPrimary` field. Consumers display images by ascending `position`; the image with the lowest position is the primary display image. Equal positions are permitted, so callers should assign deterministic positions.

### Variants (`variants[]`)

| Field | Type | Required | Default | Validation/behavior | Meaning |
|---|---|---:|---|---|---|
| `sku` | string | Yes | — | String; schema trims and uppercases; unique sparse multikey index across products | Variant stock-keeping identifier and search target. |
| `name` | string | Yes | — | String, trimmed | Variant display name. |
| `attributes` | map/object of string values | No | `{}` | DTO checks only that it is an object; schema casts values as strings | Variant-specific choices such as `{ "Size": "Medium" }`. |
| `price` | number | No | — | Minimum 0 | Optional variant price. It is not used by product price filtering/sorting. |
| `imageUrl` | string | No | — | String, trimmed | Variant-specific image URL; URL format is not validated. |
| `stockReference` | ObjectId (`Inventory`) | No | — | MongoId input; `select: false` | Optional variant inventory reference. No inventory integration logic exists. |
| `isActive` | boolean | No | `true` | Boolean | Variant availability state; unrelated to product `status`/`isAvailable`. |

SKU uniqueness is database-enforced by the unique sparse index on `variants.sku`. Schema normalization uppercases stored SKUs, so uniqueness is effectively checked on the normalized value. Duplicate-key errors from either slug, productId, or SKU are translated to the shared message `Product slug or variant SKU already exists` (the message does not mention productId).

### Product attributes (`attributes[]`)

| Field | Type | Required | Default | Validation | Meaning |
|---|---|---:|---|---|---|
| `name` | string | Yes | — | String, trimmed | Dynamic dimension name, such as `Color`. |
| `values` | string[] | Yes | `[]` at schema level | Array; every item string | Allowed/displayed choices for the dimension. Empty arrays and duplicate names/values are not rejected. |

These product-wide attributes are metadata only. The code does not cross-check them against each variant’s attribute map.

### Customization (`customization`)

| Field | Type | Required | Default | Meaning |
|---|---|---:|---|---|
| `text` | boolean | No | `false` | Product accepts text customization. |
| `images` | boolean | No | `false` | Product accepts image customization. |
| `spotifyLink` | boolean | No | `false` | Product accepts a Spotify-link customization. |

The flags are stored only; no Product service behavior is conditioned on them.

### SEO (`seo`)

| Field | Type | Required | Default | Validation | Meaning |
|---|---|---:|---|---|---|
| `title` | string | No | — | Schema trims and limits to 70 | SEO title. DTO itself has no max decorator, but schema validation still applies on create/update. |
| `description` | string | No | — | Schema trims and limits to 170 | Meta description. |
| `keywords` | string[] | No | `[]` | Array; every item string | SEO keyword metadata. Not searched/indexed. |
| `canonicalUrl` | string | No | — | String, trimmed | Canonical address; URL format is not validated. |

### Ratings (`ratings`) and review count

| Field | Type | Required | Default | Validation | Meaning |
|---|---|---:|---|---|---|
| `ratings.average` | number | No | `0` | 0–5 inclusive | Aggregate average supplied by callers. |
| `ratings.distribution` | map/object of numbers | No | `{}` | DTO checks only “object”; schema casts values to numbers | Caller-supplied rating bucket counts. Keys/ranges/nonnegative counts are not validated. |
| `reviewCount` | integer | No | `0` | Minimum 0 | Aggregate number of reviews. It is not calculated from `distribution`. |

No rating query parameter or rating sort is implemented.

## 4. Required vs Optional Fields

### Required on create

At the top level: `name`, `slug`, `category`, and `pricing`.

If an optional nested item is supplied, its required members are:

- Each `images[]` item: `url`.
- Each `variants[]` item: `sku`, `name`.
- Each `attributes[]` item: `name`, `values`.
- Customizations, SEO, and rating objects have no required members.

### Optional on create

`productId`, `shortDescription`, `longDescription`, `images`, `variants`, `attributes`, `customization`, `stockReference`, `seo`, `status`, `tags`, `ratings`, `reviewCount`, `isAvailable`, and `isFeatured`, plus all nested fields not identified as required above.

### Auto-generated/defaulted

| Field | Behavior |
|---|---|
| `_id` | MongoDB generates it. |
| `productId` | Generated as 10 random characters from `A–Z`, `a–z`, and `0–9` only when omitted. No retry logic handles the extremely unlikely collision. |
| `createdAt`, `updatedAt` | Managed by Mongoose timestamps. |
| Arrays | `images`, `variants`, `attributes`, `tags`, and `seo.keywords` default to `[]`. |
| Objects | `customization`, `seo`, and `ratings` default to objects whose nested defaults apply. |
| Other defaults | `status: "draft"`, `reviewCount: 0`, `isAvailable: true`, `isFeatured: false`; image `position: 0`; variant `attributes: {}`, `isActive: true`; all customization flags `false`; rating `average: 0`, `distribution: {}`. |

PATCH uses a partial create DTO; there are no fields required on update. Supplying a whole array/object replaces the corresponding value rather than merging array items.

## 5. Validation Rules

The global `ValidationPipe` uses `transform: true`, `whitelist: true`, and `forbidNonWhitelisted: true`. Query primitives are transformed where DTO decorators request it; unknown body/query properties produce HTTP 400 instead of being silently discarded. `ProductExceptionFilter` converts class-validator’s message array to one comma-separated `error.message` string with code `VALIDATION_ERROR`. Exact class-validator wording is library-generated; explicit application messages are listed verbatim below.

| Input | Rule |
|---|---|
| `productId` | String matching exactly 10 ASCII alphanumeric characters. Upload DTO has explicit message `productId must be exactly 10 alphanumeric characters`; create uses class-validator’s default regex message. |
| `name`, `slug` | DTO requires strings. Schema trims; name max 200, slug max 220 and lowercases. Empty-string rejection is not declared explicitly, though Mongoose required validation applies. |
| `shortDescription` | String; schema max 500. |
| `longDescription` | String; no declared maximum. |
| `category`, both `stockReference` fields | Valid MongoDB ObjectId syntax. Referential existence is not validated. |
| `pricing`, variant `price`| Number, minimum 0. Unlike query prices, DTO `@IsNumber()` uses its default NaN/Infinity behavior. |
| `images` | Array of nested objects. Controller upload limit is at most 20 files, but the stored `images` metadata array has no item-count limit. Position must be an integer ≥ 0. |
| `variants` | Array of nested objects. SKU/name strings; SKU is normalized uppercase when persisted. No length/count limit. |
| `attributes` | Array; `values` is an array of strings. Variant attributes need only be an object at DTO level. |
| Customization/availability/featured/variant active flags | Boolean; body string values are not explicitly transformed to booleans. |
| SEO | Strings/keyword string array; schema title max 70 and description max 170. No keyword-count or keyword-length limit. |
| `status` | Exactly `draft`, `active`, `inactive`, or `archived`. |
| `tags` | Array of strings; no count or per-tag length limit. |
| `ratings.average` | Number from 0 through 5. |
| `ratings.distribution` | Object; schema values are numbers, but DTO declares no key/count/range validation. |
| `reviewCount` | Integer ≥ 0. |
| route `:id` | Service uses `Types.ObjectId.isValid`; invalid value returns 400 `Invalid product ID`. |
| upload files | One to 20 files under multipart field `images`; each ≤ 10 MiB. Both extension and MIME must match JPG/JPEG, PNG, GIF, or WEBP, otherwise 400 `Only JPG, JPEG, PNG, GIF, and WEBP images are allowed`. Zero files returns 400 `At least one image is required`. |
| upload filename | Must equal its basename and cannot be empty, `.` or `..`; otherwise 400 `Invalid image filename`. |
| deletion `path` | Must match `product_images/{10 alphanumeric chars}/{nonempty filename/path}`, not end in `/`, and contain no `..`. DTO error: `path must be a valid object path under product_images/{productId}/`; storage also guards with 400 `Invalid product image path`. |
| query pagination | `page`: integer ≥ 1, default 1. `limit`: integer 1–100, default 20. |
| query search | String, max 200. Whitespace-only search is ignored by the service. |
| query category/status | MongoId; exact status enum. |
| query booleans | Only literal query strings `true` and `false` transform to booleans; other strings fail boolean validation. |
| query prices | Finite, non-NaN number ≥ 0. If both exist and `minPrice > maxPrice`, 400 `minPrice cannot exceed maxPrice`. Decimal values are allowed. |
| query sort | `sortBy`: `createdAt`, `pricing`, or `name`; `sortOrder`: `asc` or `desc`. |

### Uniqueness

- `productId`: unique schema path/index behavior.
- `slug`: explicit unique index (and schema `lowercase`, making persisted values lowercase).
- `variants.sku`: unique sparse index across all documents and normalized uppercase.
- A MongoDB duplicate-key error (`11000`) during create/update becomes HTTP 409 `Product slug or variant SKU already exists` regardless of which of these keys collided.

## 6. Database Indexes

These are all indexes explicitly declared by `ProductSchema` (Mongoose may additionally create `_id` and path-level unique indexes according to its schema/index synchronization configuration).

| Index definition | Options/name | Purpose and current usage |
|---|---|---|
| `{ slug: 1 }` | unique; `product_slug_unique` | Enforces unique lowercased slugs. No current endpoint looks up by slug. |
| `{ category: 1 }` | `product_category` | Supports the exact category filter. |
| `{ status: 1 }` | `product_status` | Supports status filtering and the active-product count. |
| `{ "variants.sku": 1 }` | unique, sparse; `product_variant_sku_unique` | Enforces cross-product SKU uniqueness and can support SKU access, although current partial case-insensitive regex search may not efficiently use it. |

The schema has **no** text-search, featured, availability, pricing, rating, or compound index. Consequently, combined filters, regex search, featured/availability filters, pricing sorts/ranges, and default `createdAt` sorting do not have explicit Product indexes in this code.

## 7. API Documentation

### Conventions

- Base route: `/products`; the app sets no global API prefix.
- All endpoints require a bearer JWT and are admin endpoints. There are no public endpoints.
- Every successful handler returns `{ "success": true, "timestamp": "<ISO-8601>", "data": ... }` through the shared Product response utility.
- Every failure from a Product route is serialized by `ProductExceptionFilter` as `{ "success": false, "timestamp": "<ISO-8601>", "error": { "code": "...", "message": "..." } }`.
- Product `:id` always means MongoDB `_id`, not `productId`.

The examples show representative persisted data; generated `_id`, timestamps, and Firebase URL tokens vary.

### GET `/products`

Purpose: list products with combinable filters, one-field sorting, and pagination.

Authentication: bearer JWT required.

Request body: none. See [Query Parameters](#8-query-parameters).

Example request:

```http
GET /products?page=1&limit=20&search=frame&status=active&isAvailable=true&sortBy=pricing&sortOrder=asc
Authorization: Bearer <jwt>
```

Success: `200 OK`

```json
{
  "products": [
    {
      "_id": "507f1f77bcf86cd799439011",
      "productId": "AbC123xyz0",
      "name": "Handmade Photo Frame",
      "slug": "handmade-photo-frame",
      "category": "507f1f77bcf86cd799439012",
      "images": [],
      "variants": [],
      "attributes": [],
      "customization": { "text": false, "images": false, "spotifyLink": false },
      "pricing": 999,
      "seo": { "keywords": [] },
      "status": "active",
      "tags": [],
      "ratings": { "average": 0, "distribution": {} },
      "reviewCount": 0,
      "isAvailable": true,
      "isFeatured": false,
      "createdAt": "2026-08-23T10:00:00.000Z",
      "updatedAt": "2026-08-23T10:00:00.000Z"
    }
  ],
  "pagination": { "page": 1, "limit": 20, "total": 1, "totalPages": 1 }
}
```

Errors: `400` invalid query or inverted price range; `401` missing/invalid/expired JWT; unhandled database errors become `500`.

### GET `/products/stats`

Purpose: count every product and products whose status is exactly `active`.

Authentication: bearer JWT required. Request body/query: none.

Success: `200 OK`

```json
{
  "success": true,
  "timestamp": "2026-08-23T12:00:00.000Z",
  "data": { "totalProducts": 120, "activeProducts": 85 }
}
```

Errors: `401`; unhandled database errors become `500`.

### GET `/products/:id`

Purpose: retrieve one product by MongoDB ObjectId. It does not accept `productId` or slug.

Authentication: bearer JWT required.

Success: `200 OK`, with a Product under `data` in the shape shown under [Single Product](#single-product). The query is lean and schema `select: false` fields are omitted.

Errors: `400` with `Invalid product ID`; `401`; `404` with `Product not found`; unhandled database errors become `500`.

### POST `/products`

Purpose: create a Product document. For pre-uploaded images, the client should first choose a compliant `productId`, upload using it, and submit the same ID with returned URLs.

Authentication: bearer JWT required.

Request fields:

| Field | Required | Type | Description |
|---|---:|---|---|
| `productId` | No | string | Ten alphanumeric characters; generated if omitted. |
| `name` | Yes | string | Product name. |
| `slug` | Yes | string | Unique slug; persisted lowercase. |
| `shortDescription`, `longDescription` | No | string | Product copy. |
| `category` | Yes | ObjectId string | Category reference. |
| `images` | No | ProductImage[] | Image URL metadata. |
| `variants` | No | ProductVariant[] | Variants with unique SKUs. |
| `attributes` | No | ProductAttribute[] | Product-wide dynamic options. |
| `customization` | No | ProductCustomization | Supported customization flags. |
| `pricing` | Yes | number | Nonnegative base price. |
| `stockReference` | No | ObjectId string | Product inventory reference. |
| `seo` | No | ProductSeo | SEO metadata. |
| `status` | No | enum | Defaults to `draft`. |
| `tags` | No | string[] | Free-form tags. |
| `ratings` | No | ProductRating | Aggregate rating data. |
| `reviewCount` | No | integer | Nonnegative; defaults to 0. |
| `isAvailable` | No | boolean | Defaults true. |
| `isFeatured` | No | boolean | Defaults false. |

Example request:

```json
{
  "productId": "AbC123xyz0",
  "name": "Handmade Photo Frame",
  "slug": "handmade-photo-frame",
  "shortDescription": "A handmade frame",
  "longDescription": "A customizable handmade photo frame.",
  "category": "507f1f77bcf86cd799439012",
  "images": [{ "url": "https://firebasestorage.googleapis.com/example", "altText": "Handmade product", "position": 0 }],
  "variants": [{ "sku": "HHK-000001", "name": "Standard", "attributes": { "Size": "Medium", "Color": "Blue" }, "price": 999, "imageUrl": "https://firebasestorage.googleapis.com/example", "isActive": true }],
  "attributes": [{ "name": "Color", "values": ["Blue", "Red"] }],
  "customization": { "text": true, "images": true, "spotifyLink": false },
  "pricing": 999,
  "seo": { "title": "Handmade Photo Frame", "description": "A customizable handmade frame", "keywords": ["frame", "handmade"], "canonicalUrl": "https://example.com/handmade-photo-frame" },
  "status": "draft",
  "tags": ["gift", "handmade"],
  "ratings": { "average": 0, "distribution": {} },
  "reviewCount": 0,
  "isAvailable": true,
  "isFeatured": false
}
```

Success: `201 Created`; `data` contains the created Mongoose Product document.

Errors: `400` DTO/schema invalid data; `401`; `409` duplicate key with `Product slug or variant SKU already exists`; unhandled errors become `500`.

### PATCH `/products/:id`

Purpose: partially update a product by MongoDB ObjectId. All fields from create are optional but retain their create validation rules. Mongoose validators run; the updated document is returned.

Authentication: bearer JWT required.

Example request:

```json
{
  "status": "active",
  "pricing": 1099,
  "isFeatured": true,
  "images": [{ "url": "https://firebasestorage.googleapis.com/example", "altText": "Front view", "position": 0 }]
}
```

Success: `200 OK`; `data` contains the updated Product object.

Errors: `400` invalid ObjectId, DTO, or schema data; `401`; `404` `Product not found`; `409` duplicate key with the shared slug/SKU message; unhandled errors become `500`.

Important: replacing `images` does not upload/delete Firebase objects. The same separation applies to product deletion.

### DELETE `/products/:id`

Purpose: hard-delete and return one Product document by MongoDB ObjectId.

Authentication: bearer JWT required. Request body: none.

Success: `200 OK`; `data` contains the deleted lean Product object. Firebase images are not deleted.

Errors: `400` `Invalid product ID`; `401`; `404` `Product not found`; unhandled database errors become `500`.

### POST `/products/images`

Purpose: upload one or more image files to Firebase before create or update.

Authentication: bearer JWT required. Content type: `multipart/form-data`.

| Field | Required | Type | Description |
|---|---:|---|---|
| `productId` | Yes | text | Exactly 10 alphanumeric characters. |
| `images` | Yes | file[] | 1–20 accepted image files, each at most 10 MiB. |

Example request:

```bash
curl -X POST http://localhost:5000/products/images \
  -H "Authorization: Bearer <jwt>" \
  -F "productId=AbC123xyz0" \
  -F "images=@image1.jpg" \
  -F "images=@image2.webp"
```

Success: `201 Created`

```json
{
  "success": true,
  "timestamp": "2026-08-23T12:00:00.000Z",
  "data": {
    "images": [
      { "url": "https://firebasestorage.googleapis.com/v0/b/example/o/product_images%2FAbC123xyz0%2Fimage1.jpg?alt=media&token=<uuid>", "path": "product_images/AbC123xyz0/image1.jpg" }
    ]
  }
}
```

Errors: `400` invalid/missing productId, no files, invalid type, oversize/multipart limit, or invalid filename; `401`; `409` duplicate filename; Firebase/unhandled errors become `500`.

### DELETE `/products/images`

Purpose: delete exactly one Firebase object. Route declaration order ensures this static route is handled separately from `DELETE /products/:id`.

Authentication: bearer JWT required.

Request body:

| Field | Required | Type | Description |
|---|---:|---|---|
| `path` | Yes | string | Exact Firebase path below `product_images/{productId}/`. |

```json
{ "path": "product_images/AbC123xyz0/image1.jpg" }
```

Success: `200 OK`

```json
{
  "success": true,
  "timestamp": "2026-08-23T12:00:00.000Z",
  "data": { "message": "Image deleted successfully", "path": "product_images/AbC123xyz0/image1.jpg" }
}
```

Errors: `400` invalid path; `401`; `404` `Image not found`; Firebase/unhandled errors become `500`. This does not remove a URL from the Product document.

### Endpoints that do not exist

There is no get-by-slug, dedicated search route, public route, archive route, bulk route, or image-metadata mutation route. Search and filters are query parameters on `GET /products`.

## 8. Query Parameters

All parameters apply only to `GET /products`.

| Parameter | Type | Default | Allowed/range | Effect |
|---|---|---|---|---|
| `page` | integer | `1` | ≥ 1 | One-based page. |
| `limit` | integer | `20` | 1–100 | Page size. |
| `search` | string | — | max 200 | Case-insensitive literal-substring regex across name, slug, productId, and variant SKU. |
| `category` | ObjectId string | — | valid MongoId | Exact category ObjectId. |
| `status` | string enum | — | `draft`, `active`, `inactive`, `archived` | Exact status. |
| `isAvailable` | boolean | — | query text `true`/`false` | Exact availability flag. |
| `isFeatured` | boolean | — | query text `true`/`false` | Exact featured flag. |
| `minPrice` | number | — | finite, ≥ 0 | `pricing >= minPrice`. |
| `maxPrice` | number | — | finite, ≥ 0 | `pricing <= maxPrice`. |
| `sortBy` | enum | `createdAt` | `createdAt`, `pricing`, `name` | Single field used for sorting. |
| `sortOrder` | enum | `desc` | `asc`, `desc` | Ascending (`1`) or descending (`-1`). |

No `sort`, rating, tag, variant price, or category slug parameter is implemented.

## 9. Image Upload Workflow

```text
Dashboard chooses 10-character productId
              │
              ▼
POST /products/images (multipart: productId + images)
              │ controller: count, size, extension + MIME checks
              ▼
StorageService: validate basename
              │
              ▼
Firebase object: product_images/{productId}/{originalFilename}
              │ save only if object does not already exist
              ▼
Return [{ url, path }]
              │
              ▼
Dashboard places returned url in product images[]
              │
              ▼
POST /products or PATCH /products/:id
```

Allowed pairs are `.jpg`/`.jpeg` with `image/jpeg`, `.png` with `image/png`, `.gif` with `image/gif`, and `.webp` with `image/webp` (the controller actually accepts any allowed extension with any allowed MIME; it does not enforce the listed extension-to-MIME pairing). Extensions are case-normalized. The original filename is retained after a basename safety check.

Firebase save uses `resumable: false`, preserves the MIME as `contentType`, generates a UUID download token, and sets `ifGenerationMatch: 0`. Therefore an existing object at the same productId/original-filename path is **not overwritten**; Firebase 409/412 becomes HTTP 409 `An image named "<filename>" already exists for this product`.

The upload route does not check that a Product exists. This enables pre-upload, but can create orphan objects if Product creation fails. `Promise.all` uploads files concurrently and is not transactional: if one fails, earlier uploads may remain. Image deletion is also independent; removing a Product does not clean up Firebase, and deleting Firebase does not update MongoDB.

## 10. Search & Filtering

The service builds one MongoDB filter and uses it for both `find` and `countDocuments`:

```javascript
{
  $or: [
    { name: /escaped search/i },
    { slug: /escaped search/i },
    { productId: /escaped search/i },
    { "variants.sku": /escaped search/i }
  ],
  category: ObjectId(category),
  status,
  isAvailable,
  isFeatured,
  pricing: { $gte: minPrice, $lte: maxPrice }
}
```

Only supplied clauses are included. Search is trimmed; regular-expression metacharacters are escaped, so user text is treated literally, then matched case-insensitively anywhere in the four fields. It is regex search, not MongoDB `$text` search, and it does not search descriptions, tags, SEO, attributes, variant names, or Category documents.

Results use `.sort({ [sortBy]: 1 | -1 }).skip((page - 1) * limit).limit(limit).lean()`. Price filtering/sorting uses only top-level `pricing`, never variant prices. Rating sorting/filtering is absent. Featured and availability are ordinary boolean equality filters. Categories are matched by exact ObjectId without population.

## 11. Business Rules

- All Product APIs are authenticated admin APIs; there is no role/permission or public-active-product layer.
- Slugs are trimmed, lowercased, and unique, but are not generated from names and have no format constraint.
- Product IDs are ten case-sensitive alphanumeric characters. The frontend must select one before upload if it needs uploaded objects associated with the eventual product directory.
- SKUs are trimmed, uppercased, and globally unique across embedded variants. Duplicate SKUs within one product also violate the unique multikey index.
- Status transitions are unrestricted. `activeProducts` counts only exact `active`; list/get do not hide drafts, inactive, or archived products.
- `isAvailable`, product `status`, variant `isActive`, and inventory references are independent; no value derives from another.
- Product/category/inventory references are not existence-checked or populated.
- `stockReference` is `select: false`, so ordinary find results omit it. The code offers no explicit projection to retrieve it.
- Image metadata stays in submitted array order in MongoDB. Display consumers order by ascending `position`; the lowest-position image is primary. Positions are not made unique and there is no `isPrimary` field.
- PATCH array values replace the existing array as supplied. Firebase lifecycle remains manual.
- DELETE is permanent and does not cascade to images, categories, inventory, orders, or any other resource.
- Ratings and review counts are caller-controlled aggregates and can be internally inconsistent.
- Search escapes regex metacharacters, avoiding user-controlled regex syntax, but unanchored case-insensitive regex may scan many documents.

## 12. Response Format Reference

All successful Product endpoints use the shared `ProductSuccessResponse<T>` envelope. `timestamp` is generated with `new Date().toISOString()` when the controller creates the response.

### Single Product

```json
{
  "success": true,
  "timestamp": "2026-08-23T12:00:00.000Z",
  "data": {
    "_id": "507f1f77bcf86cd799439011",
    "productId": "AbC123xyz0",
    "name": "Handmade Photo Frame",
    "slug": "handmade-photo-frame",
    "category": "507f1f77bcf86cd799439012",
    "images": [{ "url": "https://firebasestorage.googleapis.com/example", "altText": "Front view", "position": 0 }],
    "variants": [{ "sku": "HHK-000001", "name": "Standard", "attributes": { "Size": "Medium" }, "price": 999, "isActive": true }],
    "attributes": [{ "name": "Size", "values": ["Medium"] }],
    "customization": { "text": false, "images": false, "spotifyLink": false },
    "pricing": 999,
    "seo": { "keywords": [] },
    "status": "draft",
    "tags": [],
    "ratings": { "average": 0, "distribution": {} },
    "reviewCount": 0,
    "isAvailable": true,
    "isFeatured": false,
    "createdAt": "2026-08-23T10:00:00.000Z",
    "updatedAt": "2026-08-23T10:00:00.000Z"
  }
}
```

Optional unset fields are absent. Map serialization is handled by Mongoose. `stockReference` fields are excluded from normal selection.

### Product List and Pagination

```json
{
  "success": true,
  "timestamp": "2026-08-23T12:00:00.000Z",
  "data": {
    "products": ["<Product object>"],
    "pagination": { "page": 1, "limit": 20, "total": 21, "totalPages": 2 }
  }
}
```

`totalPages` is `Math.ceil(total / limit)` and is `0` when `total` is zero.

### Statistics

```json
{ "success": true, "timestamp": "2026-08-23T12:00:00.000Z", "data": { "totalProducts": 120, "activeProducts": 85 } }
```

### Upload Response

```json
{
  "success": true,
  "timestamp": "2026-08-23T12:00:00.000Z",
  "data": { "images": [{ "url": "<Firebase download URL>", "path": "product_images/AbC123xyz0/image1.jpg" }] }
}
```

### Image Delete Response

```json
{ "success": true, "timestamp": "2026-08-23T12:00:00.000Z", "data": { "message": "Image deleted successfully", "path": "product_images/AbC123xyz0/image1.jpg" } }
```

### Error Response

```json
{ "success": false, "timestamp": "2026-08-23T12:00:00.000Z", "error": { "code": "PRODUCT_NOT_FOUND", "message": "Product not found" } }
```

Multiple class-validator messages are joined with `, ` into the error message string.

## 13. Error Reference

| Status | Error code | Implemented cause/message |
|---:|---|---|
| 400 | `VALIDATION_ERROR` | Global DTO/query validation; forbidden unknown property; schema/cast validation translated from create/update; `Invalid product ID`; `minPrice cannot exceed maxPrice`; `At least one image is required`; invalid image type/filename/path; multipart file size/count errors. |
| 401 | `UNAUTHORIZED` | Missing, invalid, or expired bearer JWT via Passport JWT guard. |
| 404 | `PRODUCT_NOT_FOUND` | `Product not found` for valid but absent `_id`; `Image not found` when Firebase reports 404. The canonical mapping uses the Product code for either 404 source. |
| 409 | `PRODUCT_CONFLICT` | MongoDB duplicate key: `Product slug or variant SKU already exists`; Firebase duplicate filename: `An image named "<filename>" already exists for this product`. |
| 500 | `INTERNAL_SERVER_ERROR` | Unhandled MongoDB/Firebase/runtime failures; the filter returns `Internal server error` without exposing the original exception. |

## 14. Module Workflow

### CRUD/query request

```text
Dashboard client
      │ Authorization: Bearer JWT + request
      ▼
JwtAuthGuard / JwtStrategy
      │ valid token
      ▼
Global ValidationPipe
      │ transformed, whitelisted DTO
      ▼
ProductsController
      │
      ▼
ProductsService (also the data-access layer; no repository)
      │
      ▼
Mongoose Product model ──► MongoDB `products`
      │
      ▼
Controller wraps the handler value in `{ success, timestamp, data }`
```

For list requests, `find` and `countDocuments` execute concurrently. For stats, total and active counts execute concurrently.

### Image request

```text
Dashboard client
      │ multipart upload or validated delete path
      ▼
JwtAuthGuard → ValidationPipe → ProductsController
      │ upload: interceptor validates count/size/type
      ▼
StorageService
      │ validates filename/path
      ▼
FirebaseService.bucket
      │
      ▼
Firebase Storage object / direct `{url,path}` or delete result
```

MongoDB is not touched during image upload/delete.

## 15. Developer Notes

- Swagger is served at `/api/docs`; runtime routes themselves have no `/api` prefix.
- Controller ordering places `/stats` and `/images` before `/:id`, preventing those static segments from being interpreted as IDs.
- Create/update catch all non-duplicate write errors and expose the underlying `Error.message` as a 400. Read/delete database failures are not translated.
- `productId` is marked `unique` and `sparse` despite also being required/defaulted; the generated value uses `Math.random`, and collision retry is absent.
- Schema constraints can be stricter than DTOs (notably name/slug/description/SEO lengths and string normalization). Mongoose validation is enabled explicitly for update through `runValidators: true`.
- Unique indexes require successful MongoDB index creation/synchronization to enforce constraints. The module does not call `syncIndexes` itself.
- Search and common sorts lack supporting text/compound indexes. At scale, profile query patterns before adding purpose-built indexes.
- Pagination uses `skip`, which becomes increasingly expensive for deep pages and may produce shifting pages without a tie-breaker when sort values match.
- The category and status indexes are separate; combined category/status listing has no compound index. There are no explicit featured/availability/createdAt/pricing indexes.
- Multipart upload is memory-backed by `FilesInterceptor` unless platform defaults are changed elsewhere; up to 20 × 10 MiB can therefore be significant per request.
- Firebase operations and MongoDB writes are deliberately separate and non-transactional. Callers need cleanup/reconciliation for orphaned files and stale URLs.
- No TODO or FIXME marker exists in the Product or Firebase files inspected. Potential improvements above are consequences of current behavior, not committed roadmap items.
