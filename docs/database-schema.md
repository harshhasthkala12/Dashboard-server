# Database Schema

## Persistence model

All data uses the MongoDB database selected by `MONGODB_URI`.

| Collection | Access style | Model/schema in this repository |
| --- | --- | --- |
| `products` | Mongoose | `Product` / `ProductSchema` |
| `categories` | Mongoose | `Category` / `CategorySchema` |
| `customers` | Mongoose | `Customer` / `CustomerSchema` |
| `wishlists` | Mongoose | `Wishlist` / `WishlistSchema` |
| `hampers` | Mongoose | `Hamper` / `HamperSchema` |
| `orders` | Native MongoDB collection | No Mongoose schema; shape is constructed/normalized by `OrdersService` |
| `discounts` | Native MongoDB collection | No Mongoose schema; `DiscountDocument` is a TypeScript interface inside `DiscountService` |

MongoDB supplies `_id` ObjectIds for all new documents. Products, Customers, Wishlists, and Hampers disable the Mongoose version key. Categories do not, so Mongoose Category writes can contain `__v`. Orders/Discounts bypass Mongoose document versioning entirely.

There is no OTP, administrator, session, inventory, upload metadata, or email collection in this codebase. Product/Variant fields reference an `Inventory` model name, but no Inventory schema/module is registered here.

## Products collection

Collection: `products`; timestamps enabled; `versionKey: false`.

| Field | Type | Required | Default / validation | Description |
| --- | --- | --- | --- | --- |
| `_id` | ObjectId | MongoDB | Generated | Internal Product identity used by API paths and references |
| `productId` | string | Yes | Generated 10-character mixed-case alphanumeric; regex; unique sparse | External/pre-upload grouping ID |
| `name` | string | Yes | Trim, max 200 | Display name |
| `slug` | string | Yes | Trim, lowercase, max 220, unique index | URL-style identifier, though this dashboard reads by ObjectId |
| `shortDescription` | string | No | Trim, max 500 | Summary |
| `longDescription` | string | No | Trim | Full description |
| `category` | ObjectId ref `Category` | Yes | Mongoose cast; no existence check in Product service | Category relationship |
| `images` | ProductImage[] | No | `[]` | Stored Firebase/external image metadata |
| `variants` | ProductVariant[] | No | `[]` | Embedded sellable variations |
| `attributes` | ProductAttribute[] | No | `[]` | Product-level selectable/descriptive values |
| `customization` | ProductCustomization | No | Empty object then subfield defaults | Product-level customization capabilities |
| `pricing` | number | Yes | Min 0 | Base Product price |
| `stockReference` | ObjectId ref `Inventory` | No | `select: false` | Optional external inventory link; Inventory model absent here |
| `seo` | ProductSeo | No | Empty object then subfield defaults | SEO metadata |
| `status` | string enum | Yes | `draft`; `draft|active|inactive|archived` | Lifecycle state |
| `tags` | string[] | No | `[]` | Labels |
| `ratings` | ProductRating | No | Empty object then subfield defaults | Aggregate rating data |
| `reviewCount` | number | No | 0, min 0 | Review count |
| `isAvailable` | boolean | No | true | Coarse availability flag |
| `isFeatured` | boolean | No | false | Featured-list filter flag |
| `createdAt`, `updatedAt` | Date | Automatic | Mongoose timestamps | Audit timestamps |

### Product embedded documents

Embedded schemas set `_id: false`, so array elements do not get their own Mongo ObjectIds.

#### ProductImage

| Field | Type | Required | Default / validation |
| --- | --- | --- | --- |
| `url` | string | Yes | Trim |
| `altText` | string | No | Trim |
| `position` | number | No | 0, min 0 |

The backend does not validate URL format. Image display ordering is a consumer concern; storage preserves the supplied array/position values.

#### ProductVariant

| Field | Type | Required | Default / validation |
| --- | --- | --- | --- |
| `sku` | string | Yes | Trim, uppercase; unique sparse multikey index across Products |
| `name` | string | Yes | Trim |
| `attributes` | Map<string,string> | No | Empty Map |
| `price` | number | No | Min 0 |
| `imageUrl` | string | No | Trim |
| `stockReference` | ObjectId ref `Inventory` | No | Selected out by default |
| `isActive` | boolean | No | true |

#### ProductAttribute

| Field | Type | Required | Default / validation |
| --- | --- | --- | --- |
| `name` | string | Yes | Trim |
| `values` | string[] | Yes | Default `[]` |

#### ProductCustomization

`text`, `images`, and `spotifyLink` are booleans, each defaulting to false.

#### ProductSeo

| Field | Type | Required | Default / validation |
| --- | --- | --- | --- |
| `title` | string | No | Trim, max 70 |
| `description` | string | No | Trim, max 170 |
| `keywords` | string[] | No | `[]` |
| `canonicalUrl` | string | No | Trim; no URL validator |

#### ProductRating

| Field | Type | Required | Default / validation |
| --- | --- | --- | --- |
| `average` | number | No | 0, range 0–5 |
| `distribution` | Map<string,number> | No | Empty Map |

## Categories collection

Collection: `categories`; timestamps enabled; default Mongoose version key is enabled.

| Field | Type | Required | Default / validation | Description |
| --- | --- | --- | --- | --- |
| `_id` | ObjectId | MongoDB | Generated | Category identity |
| `name` | string | Yes | Trim | Display name |
| `slug` | string | Yes | Trim, lowercase; unique index | Unique slug |
| `description` | string | No | Trim | Searchable text |
| `image` | CategoryImage or null | No | null | Contains only URL |
| `seo` | CategorySeo | No | Empty object, `keywords: []` | SEO text |
| `parent` | ObjectId ref `Category` or null | No | null | Direct parent |
| `children` | ObjectId[] ref `Category` | No | `[]` | Direct children |
| `level` | number | No | 0, min 0 | Caller-maintained hierarchy level |
| `isActive` | boolean | No | true | Activity flag |
| `createdAt`, `updatedAt` | Date | Automatic | Mongoose timestamps | Audit timestamps |
| `__v` | number | Mongoose | 0 initially | Category version key; often excluded by service projections |

`CategoryImage` has required trimmed string `url`. `CategorySeo` has optional trimmed strings `title`/`description` and string-array `keywords` defaulting to empty.

`productCount` is never stored. It is calculated from Products during Category reads.

## Customers collection

Collection: `customers`; timestamps enabled; version key disabled.

| Field | Type | Required | Default / validation | Description |
| --- | --- | --- | --- | --- |
| `_id` | ObjectId | MongoDB | Generated | Customer identity |
| `firebaseUid` | string | Yes | Trim, unique index | External Firebase identity produced outside this server |
| `name` | string | Yes | Trim | Customer name |
| `phone` | string | Yes | Trim, unique index | Customer phone; no schema format check |
| `orders` | ObjectId[] ref `Order` | No | `[]` | Stored order references used only for array-length count here |
| `createdAt`, `updatedAt` | Date | Automatic | Mongoose timestamps | Audit timestamps |

This server does not create/update Customers and does not register an `Order` Mongoose model. The `orders` reference name is metadata only in this process; CustomersService never populates it.

## Wishlists collection

Collection: `wishlists`; timestamps enabled; version key disabled.

| Field | Type | Required | Default / validation | Description |
| --- | --- | --- | --- | --- |
| `_id` | ObjectId | MongoDB | Generated | Wishlist identity |
| `customer` | ObjectId ref `Customer` | Yes | Unique index | One Wishlist per Customer |
| `products` | ObjectId[] ref `Product` | No | `[]` | Product references populated for admin reads |
| `createdAt`, `updatedAt` | Date | Automatic | Mongoose timestamps | Audit timestamps |

The schema does not enforce uniqueness within the `products` array. This server exposes no Wishlist writes.

## Hampers collection

Collection: `hampers`; timestamps enabled; version key disabled.

| Field | Type | Required | Default / validation | Description |
| --- | --- | --- | --- | --- |
| `_id` | ObjectId | MongoDB | Generated | Hamper identity |
| `hamperId` | string | Yes | Generated 10-character alphanumeric; regex; unique sparse | External Hamper identifier |
| `name` | string | Yes | Trim, max 200 | Name |
| `slug` | string | Yes | Trim, lowercase, max 220; unique | Slug |
| `shortDescription` | string | No | Trim, max 500 | Summary |
| `longDescription` | string | No | Trim | Full text |
| `images` | HamperImage[] | No | `[]`; maximum 20 | Image URL metadata; no Firebase action here |
| `products` | HamperItem[] | Yes | At least one | Product composition |
| `pricing` | number | Yes | Min 0 | Independent Hamper price |
| `tags` | string[] | No | `[]`; maximum 20 | Labels |
| `status` | string enum | Yes | `draft`; `draft|active|inactive|archived` | Lifecycle |
| `isAvailable` | boolean | No | true | Availability |
| `isFeatured` | boolean | No | false | Featured flag |
| `createdAt`, `updatedAt` | Date | Automatic | Mongoose timestamps | Audit timestamps |

### Hamper embedded documents

`HamperImage` is identical in shape to Product image metadata: required trimmed `url`, optional trimmed `altText`, `position` default 0/min 0.

Each `HamperItem` has:

| Field | Type | Required | Default / validation |
| --- | --- | --- | --- |
| `product` | ObjectId ref `Product` | Yes | Service verifies referenced distinct IDs exist on create/update |
| `quantity` | number | Yes | Min 1 (DTO requires integer) |
| `customization` | embedded object | No | Empty object; booleans `text`, `images`, `spotifyLink` default false |

Items have no `_id`. Duplicate references are not prohibited; the service deduplicates IDs only while checking existence.

## Discounts collection

Collection: `discounts`; native driver access, so the following is the service's canonical write shape rather than a database-enforced Mongoose schema.

| Field | Type | Required for service-created docs | Validation/default | Description |
| --- | --- | --- | --- | --- |
| `_id` | ObjectId | MongoDB | Generated by insert | Internal identity |
| `discountId` | string | Yes | Generated `DISC-` plus at least four padded digits; unique index | Business identity |
| `title` | string | Yes | DTO trims/non-empty | Display title |
| `discountMode` | string | Yes | `FLAT|UPTO` | Presentation/application mode snapshot |
| `discountType` | string | Yes | `AMOUNT|PERCENTAGE` | Calculation type |
| `value` | number | Yes | >=1; percentage <=100 | Discount magnitude |
| `startAt` | Date | Yes | Valid parsed ISO request date | Inclusive active start |
| `endAt` | Date | Yes | Strictly after start | Inclusive active end in status resolver |
| `status` | string | Yes | `ACTIVE|STOPPED|EXPIRED|SCHEDULED` | Stored value; stopped is authoritative, other values are derived on reads |
| `createdAt`, `updatedAt` | Date | Yes | Explicitly assigned | Audit timestamps |

`findAll` and `findOne` return a status resolved against the current request time without necessarily persisting that derived value. Stop persists `STOPPED`; resume persists a date-derived value.

## Orders collection

Collection: `orders`; native driver access. New manual orders use the v2 shape below. The service can normalize legacy item/payment fields while reading; the migration script can rewrite them persistently.

| Field | Type | Required for new manual order | Validation/default | Description |
| --- | --- | --- | --- | --- |
| `_id` | ObjectId | MongoDB | Generated by insert | Internal identity |
| `orderNumber` | string | Yes | `ORD-YYYYMMDD-` + 12 uppercase hex chars; date in Asia/Kolkata; unique | Business identity |
| `accessTokenHash` | string | Yes | SHA-256 of 32 random bytes | Private compatibility field; random source token discarded/not returned |
| `idempotencyKeyHash` | string | Yes | SHA-256 of independent 32 random bytes | Private compatibility field; not tied to a request header |
| `requestFingerprint` | string | Yes | SHA-256 of recursively key-sorted input JSON | Private compatibility field; not queried for deduplication |
| `customer` | object | Yes | DTO validated | Guest/manual customer snapshot |
| `items` | OrderItem[] | Yes | At least one; canonicalized; monetary checks | Immutable purchase snapshots |
| `pricing` | object | Yes | INR; cross-field checks | Pricing totals |
| `appliedDiscount` | object | No | Copied snapshot after calculation check | Optional Discount snapshot, no reference lookup |
| `shipping` | address object | Yes | DTO validated | Shipping snapshot |
| `billing` | address object | Yes | DTO validated | Billing snapshot |
| `payment` | object | Yes | Method/status/split/date rules | Payment snapshot/status |
| `status` | string | Yes | Defaults `pending`; enum on creation/update DTO | Order lifecycle state |
| `timeline` | array | Yes | Starts with creation status/timestamp | Status history |
| `createdAt`, `updatedAt` | Date | Yes | Explicitly assigned | Audit timestamps |

Private fields are excluded from API create/list/detail/status-update results with a native Mongo projection.

### Order customer

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `customerName` | string | Yes | Trimmed/non-empty |
| `guestPhone` | string | Yes | Non-empty; no phone format validator |
| `guestEmail` | string | No | Email validator |

There is no Customer ObjectId in new manual orders, so this shape represents a guest/manual snapshot even though the route itself is authenticated as an administrator.

### Order item and Variant snapshot

Stored new item shape:

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `variantSnapshot` | object | Yes | Canonicalized from preferred or legacy request |
| `quantity` | integer | Yes | >=1 |
| `subtotal` | number | Yes | Exactly `quantity * variantSnapshot.price` in integer paise |

Variant snapshot fields: non-empty string `sku`, non-empty string `name`, non-negative max-two-decimal `price`, object `attributes` (default `{}`), and optional string `imageUrl`.

No Product ObjectId/Variant reference is stored in v2 items. Catalog changes/deletions therefore do not change stored snapshots.

### Order pricing

| Field | Type | Required | Rule/default |
| --- | --- | --- | --- |
| `currency` | string | Yes | Always `INR` in stored new orders |
| `subtotal` | number | Yes | Sum of item subtotals |
| `discount` | number | Yes | Default 0; must match `appliedDiscount` when present |
| `shippingFee` | number | Yes | Default 0 |
| `grandTotal` | number | Yes | `subtotal - discount + shippingFee`, non-negative |

All values must convert exactly to integer paise and remain safe integers.

### Applied Discount snapshot

Optional fields: non-empty `discountId`, non-empty `title`, `discountMode` (`FLAT|UPTO`), `discountType` (`AMOUNT|PERCENTAGE`), and numeric `value >= 1` (percentage <=100). The Order service does not query `discounts`; it verifies the supplied snapshot's arithmetic only.

### Shipping and billing address

Each contains required strings `fullName`, `phone`, `addressLine1`, `city`, `state`, `postalCode`, `country`; optional `email`, `addressLine2`, and `landmark`. The DTO enforces non-empty on required values and email syntax where present, but no phone/postal/country normalization.

### Payment

| Field | Type | Required | Rule/default |
| --- | --- | --- | --- |
| `method` | string | Yes | `cod|online|partial_cod|upi` |
| `status` | string | Yes | `pending|paid|failed|refunded` |
| `onlineAmount` | number | Yes in stored new docs | Derived/validated from method and grand total |
| `codAmount` | number | Yes in stored new docs | Derived/validated from method and grand total |
| `merchantOrderId` | string | Yes in stored new docs | Request value or `orderNumber` |
| `paidAt` | Date | No | Supplied only for paid/refunded; auto-now for paid |
| `transactionId` | string | No | Copied when truthy |

UPI is retained and treated like online payment. Partial COD requires both portions, each positive, summing to grand total.

### Timeline

Each entry has `{ status, timestamp }`. Creation inserts one entry. Status updates append only when the requested status differs from both the document's current status and its last timeline status. There is no transition constraint.

### Legacy read compatibility

When an old item lacks `variantSnapshot`, reads synthesize one using `variantId` or `productId`/`LEGACY-n` for SKU, stored `name`, `unitPrice`, `attributes`, and optional `imageUrl`. Missing payment amount fields are inferred only for COD/online/UPI, and a missing merchant order ID is returned as the Order number. Read normalization does not persist changes.

The migration script described in `docs/modules/ORDER_MIGRATION_V2.md` can persist canonical item/payment backfills and reports unresolved items/partial-COD records instead of guessing them.

## Relationships

```mermaid
erDiagram
    CATEGORY ||--o{ PRODUCT : "Product.category"
    CATEGORY o|--o{ CATEGORY : "parent / children"
    CUSTOMER ||--o| WISHLIST : "Wishlist.customer (unique)"
    WISHLIST }o--o{ PRODUCT : "Wishlist.products"
    HAMPER }o--o{ PRODUCT : "Hamper.products.product"
    CUSTOMER }o--o{ ORDER : "Customer.orders IDs (not populated here)"
    DISCOUNT ||--o{ ORDER : "snapshot only; no ObjectId ref"
```

Relationship behavior:

- `Product.category` is a required ObjectId reference, but Product create/update does not verify Category existence.
- Category parent/children are redundant direct links synchronized by service operations without a transaction.
- Wishlist Customer is unique, producing at most one Wishlist per Customer when the index is present.
- Wishlist Product and Hamper Product references are populated through the Product model. Missing referenced Products are removed from populated arrays by normal Mongoose population behavior; the stored dangling IDs remain unless another writer cleans them.
- Hamper create/update verifies referenced Products exist but does not snapshot them; later Product changes affect populated Hamper detail.
- Customer `orders` carries `ref: 'Order'`, but this server has no Order Mongoose model and only uses array length.
- Order `appliedDiscount` is a value snapshot, not a Mongo reference; Order items are also snapshots in v2.
