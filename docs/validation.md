# Validation Reference

## Global ValidationPipe

Every controller parameter decorated with `@Body()` or `@Query()` and a DTO class is processed by one global pipe:

```text
whitelist: true
transform: true
forbidNonWhitelisted: true
```

Effects:

- DTO-decorated fields are the only accepted body/query properties.
- Unknown fields produce 400 instead of being silently discarded.
- `class-transformer` property transforms and `@Type` conversions execute.
- DTO property initializers supply defaults when a plain request is transformed to an instance.
- Nested validation occurs only where `@ValidateNested` and `@Type` are present.
- Path parameters are plain strings unless a service validates them; no global `ParseMongoIdPipe` exists.

There is no custom global `exceptionFactory`, so non-Product/Hamper validation failures use Nest's standard array of constraint messages. Product/Hamper filters join that array into a single comma-separated message.

## Auth DTO

### `LoginDto`

| Field | Transform | Validators |
| --- | --- | --- |
| `email` | Trim and lowercase when string | `IsEmail`; required by absence of `IsOptional` |

Issuer-secret header validation is implemented in `AuthService`, not a DTO.

## Product DTOs

### `CreateProductDto`

| Field | Validators | Notes |
| --- | --- | --- |
| `productId?` | `IsString`, regex exactly 10 alphanumeric | Schema generates if absent |
| `name` | `IsString` | Schema additionally maxes/trims |
| `slug` | `IsString` | Schema additionally lowercases/maxes/trims |
| `shortDescription?`, `longDescription?` | `IsString` | Schema supplies length/trim rules where configured |
| `category` | `IsMongoId` | No existence lookup in Product service |
| `images?` | `IsArray`, nested `ProductImageDto` | — |
| `variants?` | `IsArray`, nested `ProductVariantDto` | — |
| `attributes?` | `IsArray`, nested `ProductAttributeDto` | — |
| `customization?` | Nested `ProductCustomizationDto` | — |
| `pricing` | `IsNumber`, `Min(0)` | DTO does not explicitly disallow Infinity/NaN, but JSON cannot represent them normally; schema min applies |
| `stockReference?` | `IsMongoId` | Inventory model absent |
| `seo?` | Nested `ProductSeoDto` | — |
| `status?` | `IsEnum(PRODUCT_STATUS)` | — |
| `tags?` | `IsArray`, every value `IsString` | — |
| `ratings?` | Nested `ProductRatingDto` | — |
| `reviewCount?` | `IsInt`, `Min(0)` | — |
| `isAvailable?`, `isFeatured?` | `IsBoolean` | JSON booleans required; no string transform on bodies |

Embedded DTOs:

- `ProductImageDto`: string `url`; optional string `altText`; optional integer `position >= 0`.
- `ProductVariantDto`: strings `sku`/`name`; optional object `attributes`; optional number `price >= 0`; optional string `imageUrl`; optional MongoId `stockReference`; optional boolean `isActive`.
- `ProductAttributeDto`: string `name`; string-array `values`.
- `ProductCustomizationDto`: optional booleans `text`, `images`, `spotifyLink`.
- `ProductSeoDto`: optional strings `title`, `description`, `canonicalUrl`; optional string-array `keywords`. URL syntax and schema max lengths are not DTO validators.
- `ProductRatingDto`: optional numeric `average` range 0–5; optional object `distribution`.

`UpdateProductDto` is Swagger `PartialType(CreateProductDto)`, making every create field optional while retaining validators for supplied values.

### `ProductQueryDto`

| Field | Transform/default | Validators |
| --- | --- | --- |
| `page` | Number, default 1 | Integer, min 1 |
| `limit` | Number, default 20 | Integer 1–100 |
| `search?` | None | String, max 200 |
| `category?` | None | MongoId |
| `status?` | None | Product status enum |
| `isAvailable?`, `isFeatured?` | Exact strings `true`/`false` become booleans; other values unchanged | Boolean |
| `minPrice?`, `maxPrice?` | Number | Finite/non-NaN number, min 0 |
| `sortBy` | Default `createdAt` | `createdAt|pricing|name` |
| `sortOrder` | Default `desc` | `asc|desc` |

Service cross-field validation rejects `minPrice > maxPrice`.

### Product storage DTOs/interceptor validation

- `UploadProductImagesDto.productId`: string matching exactly 10 alphanumeric characters.
- Upload requires at least one `images` file. Multer caps 20 and 10 MiB each and checks both extension and MIME.
- `DeleteProductImageDto.path`: string matching the Product folder pattern with no `..`/trailing slash; `StorageService` independently checks again.

## Category DTOs

### `CreateCategoryDto`

| Field | Validators |
| --- | --- |
| `name`, `slug` | String, required |
| `description?` | String |
| `seo?` | Nested `CategorySeoDto` |
| `parent?` | MongoId; `null` is skipped by `IsOptional` |
| `children?` | Array, every value MongoId |
| `level?` | Integer, min 0 |
| `isActive?` | Boolean |

`CategorySeoDto` accepts optional string `title`, optional string `description`, and optional string-array `keywords`.

`UpdateCategoryDto` makes every field optional. Services additionally validate route IDs. Mongoose performs casts, required/default behavior, and unique slug enforcement. There is no DTO/service validation for parent/child existence, cycles, self-reference, consistent level, or Product referential integrity.

Category file upload has interceptor validation identical to one Product file: allowed JPG/JPEG/PNG/GIF/WEBP extension and MIME, 10 MiB max, plus explicit missing-file and storage filename checks.

## Order DTOs

### `CreateManualOrderDto`

Top-level object validators require defined nested objects for `customer`, `pricing`, `shipping`, `billing`, and `payment`; `items` must be an array with at least one nested item. `appliedDiscount` is optional. `status` defaults to `pending` and must be an Order status enum.

#### Customer

| Field | Transform | Validators |
| --- | --- | --- |
| `customerName` | Trim string | String, non-empty |
| `guestPhone` | None | String, non-empty |
| `guestEmail?` | None | Email |

#### Address

Required string/non-empty: `fullName`, `phone`, `addressLine1`, `city`, `state`, `postalCode`, `country`. Optional `email` must be an email. Optional `addressLine2` and `landmark` must be strings. Only customer name is trimmed; address fields are not transformed.

#### Item

| Field | Validation behavior |
| --- | --- |
| `variantSnapshot?` | Optional object; nested `ManualOrderVariantSnapshotDto` |
| `productId?` | If snapshot is absent: must be MongoId. It is marked deprecated and not stored on new Order |
| `name?` | If snapshot is absent: string/non-empty |
| `unitPrice?` | If snapshot is absent: number >=0 with max two decimal places |
| `variantId?`, `slug?`, `imageUrl?` | Optional strings, deprecated |
| `attributes?` | Optional object, deprecated |
| `quantity` | Integer >=1 |
| `subtotal` | Number >=0, max two decimal places |

When `variantSnapshot` is present, conditional validation skips the legacy-required checks. Legacy properties are still whitelisted and accepted but service canonicalization ignores them in favor of the snapshot.

Variant snapshot requires non-empty strings `sku` and `name`, non-negative max-two-decimal `price`, object `attributes` (property initializer `{}`), and optional string `imageUrl`.

#### Pricing

`subtotal` and `grandTotal` are required non-negative max-two-decimal numbers. `discount` and `shippingFee` have default 0 and the same numeric rules. `currency` defaults to `INR` and must equal it.

#### Applied Discount

Requires non-empty strings `discountId`/`title`, `DiscountMode`, `DiscountType`, and numeric `value >= 1` with max two decimals. `DiscountValueConstraint` caps percentages at 100.

#### Payment

Requires Payment method/status enums. Optional `onlineAmount`/`codAmount` are non-negative max-two-decimal numbers. Optional `merchantOrderId` is a non-empty string. Optional `paidAt` is a strict ISO date string. Optional `transactionId` is a string.

#### Order service validation

After DTO validation, the service enforces:

- complete snapshot after canonicalization;
- exact paise arithmetic for item/pricing totals;
- maximum two decimal places and safe-integer totals;
- grand total not negative;
- supplied applied-discount arithmetic;
- method-specific payment split;
- positive partial-COD parts summing to total;
- paidAt only for paid/refunded and valid Date conversion.

The service does not validate current Products/Discount documents or status transitions.

### `AdminOrderQueryDto`

| Field | Transform/default | Validators / service checks |
| --- | --- | --- |
| `page` | Number/default 1 | Integer >=1 |
| `limit` | Number/default 20 | Integer 1–100 |
| `from?`, `to?` | None | Regex `YYYY-MM-DD`; service verifies actual calendar date and ordering |
| `month?` | None | Regex `YYYY-MM`; service verifies month 1–12 and forbids with from/to |
| `minPrice?`, `maxPrice?` | Number | Finite number >=0; service rejects inverted range |
| `status?` | None | Order status enum |
| `paymentMethod?` | None | Payment method enum |
| `paymentStatus?` | None | Payment status enum |
| `search?` | None | String max 200 |
| `sortBy` | Default `createdAt` | `createdAt|pricing.grandTotal` |
| `sortOrder` | Default `desc` | `asc|desc` |

`UpdateOrderStatusDto` permits optional Order `status` and Payment `paymentStatus`; service requires at least one. `DeleteOrdersByCustomerDto` trims and requires a non-empty string.

## Discount DTOs

### `CreateDiscountDto`

| Field | Transform | Validators |
| --- | --- | --- |
| `title` | Trim string | String, non-empty |
| `discountMode` | None | `FLAT|UPTO` |
| `discountType` | None | `AMOUNT|PERCENTAGE` |
| `value` | None | Finite/non-NaN number >=1; custom percentage max 100 |
| `startAt` | None | Strict ISO date string |
| `endAt` | None | Strict ISO date string; custom constraint compares to supplied start |

`DiscountPeriodConstraint` returns true on partial update when `startAt` is absent; `DiscountService` always validates the combined stored/new date range. The service also repeats amount/percentage bounds.

`UpdateDiscountDto` is `PartialType` with `skipNullProperties: false`: omitted fields are optional, while explicit null is validated and rejected. The service rejects an update with no editable fields. `discountId`, `status`, timestamps, and arbitrary fields are not whitelisted.

### `DiscountQueryDto`

`page`/`limit` number-transform with defaults 1/20 and bounds 1+, 1–100. Optional `search` is string max 200. Optional status is the Discount status enum. Sort defaults to `createdAt desc`, allowing `createdAt|startAt` and `asc|desc`.

## Hamper DTOs

### `CreateHamperDto`

| Field | Validators |
| --- | --- |
| `hamperId?` | String, exactly 10 alphanumeric |
| `name` | String, max 200 |
| `slug` | String, max 220 |
| `shortDescription?` | String, max 500 |
| `longDescription?` | String |
| `images?` | Array max 20, nested `HamperImageDto` |
| `products` | Array min 1, nested `HamperItemDto` |
| `pricing` | Finite/non-NaN number >=0 |
| `tags?` | String array max 20 |
| `status?` | Hamper status enum |
| `isAvailable?`, `isFeatured?` | Boolean |

`HamperImageDto` requires string `url`, optional string `altText`, optional integer `position >=0`. URL syntax is not checked.

`HamperItemDto` requires Product MongoId and integer quantity >=1; nested optional customization accepts optional boolean `text`, `images`, `spotifyLink`.

`UpdateHamperDto` makes all create fields optional. If `products` is supplied, `HampersService` deduplicates IDs for one existence count, rejects invalid IDs, and rejects if not every distinct Product exists. Duplicate Product entries in the array are allowed.

### `HamperQueryDto`

`page`/`limit` are number-transformed with defaults and bounds; `search` is optional string max 200; status is the Hamper enum; availability/featured use exact-string boolean transforms; sort allows `createdAt|pricing|name` and `asc|desc` with `createdAt desc` defaults.

## Customer path validation

Customers have no request DTOs because routes are read-only. `CustomersService` uses `Types.ObjectId.isValid` for `customerId`, returning 400 before database calls. Product/Category/Hamper services use the same pattern for their `:id` parameters.

Order numbers and Discount IDs are exact strings with no syntactic path validation; malformed values simply fail lookup and return 404.

## Mongoose validation after DTOs

Mongoose `create` and update with `runValidators: true` add schema casting, trimming/casing, required checks, max/min/enum/array custom validators, embedded defaults, and ObjectId casts. Unique declarations are database indexes rather than Mongoose validators; duplicate errors are mapped by Product/Category/Hamper services.

Native Order/Discount collections receive no database schema validation from this repository. Their service-created writes rely on DTO/service code.
