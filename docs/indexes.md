# MongoDB Indexes

## Index initialization paths

- Mongoose schemas declare indexes for Products, Categories, Customers, Wishlists, and Hampers. This repository does not override Mongoose `autoIndex`, so creation follows the installed Mongoose/runtime defaults and MongoDB state.
- `OrdersService.onModuleInit` lists existing indexes and creates each missing definition. Startup therefore requires `listIndexes` and `createIndex` privileges on `orders`.
- `DiscountService.onModuleInit` calls `createIndex` for all four definitions on every startup. MongoDB treats matching definitions idempotently.
- `scripts/migrate-orders-v2.ts --apply` creates the same Order index set after migration. Dry-run mode does not create them.
- Every MongoDB collection also has the automatic unique `_id_` index; it is not repeated in the table.

## Complete index table

| Collection | Key | Options / name | Implementation purpose |
| --- | --- | --- | --- |
| `products` | `{ productId: 1 }` | Unique, sparse; generated name normally `productId_1` | Enforces the 10-character business/upload grouping ID when present; creation schema always supplies one |
| `products` | `{ slug: 1 }` | Unique, name `product_slug_unique` | Enforces Product slug uniqueness |
| `products` | `{ category: 1 }` | Name `product_category` | Supports Product Category filtering and Category Product-count aggregation |
| `products` | `{ status: 1 }` | Name `product_status` | Supports Product status filter and active Product stats count |
| `products` | `{ "variants.sku": 1 }` | Unique, sparse, name `product_variant_sku_unique` | Enforces Variant SKU uniqueness across Product documents and supports SKU equality/indexed operations; current search uses regex |
| `categories` | `{ slug: 1 }` | Unique, name `category_slug_unique` | Enforces Category slug uniqueness |
| `categories` | `{ isActive: 1, level: 1 }` | Name `category_level_listing` | Declared for active/level listing; current `/categories/parents` filters only `level != 0` and does not filter `isActive` |
| `categories` | `{ name: "text", description: "text", "seo.keywords": "text" }` | Name `category_text_search`; weights name 10, keywords 5, description 2 | Declared text search index; no current dashboard endpoint uses `$text` |
| `customers` | `{ firebaseUid: 1 }` | Unique, name `customer_firebase_uid_unique` | Enforces one Customer per external Firebase UID |
| `customers` | `{ phone: 1 }` | Unique, name `customer_phone_unique` | Enforces unique Customer phone |
| `wishlists` | `{ customer: 1 }` | Unique, name `wishlist_customer_unique` | Enforces at most one Wishlist per Customer and supports Customer Wishlist lookup |
| `hampers` | `{ hamperId: 1 }` | Unique, sparse; generated name normally `hamperId_1` | Enforces Hamper business ID |
| `hampers` | `{ slug: 1 }` | Unique, name `hamper_slug_unique` | Enforces Hamper slug uniqueness |
| `hampers` | `{ status: 1 }` | Name `hamper_status` | Supports Hamper status filtering |
| `hampers` | `{ isFeatured: 1 }` | Name `hamper_featured` | Supports featured Hamper filtering |
| `hampers` | `{ "products.product": 1 }` | Name `hamper_product` | Supports finding Hampers that contain a Product; no current endpoint exposes that query |
| `orders` | `{ orderNumber: 1 }` | Unique | Enforces business Order number and supports detail/status/delete lookup |
| `orders` | `{ createdAt: -1 }` | Non-unique | Default list sort and date/month filtering |
| `orders` | `{ "customer.guestPhone": 1 }` | Non-unique | Customer phone lookup; current search uses unanchored regex, which may not fully exploit it |
| `orders` | `{ "customer.guestEmail": 1 }` | Sparse | Avoids indexing absent guest emails and supports equality operations; current search uses regex |
| `orders` | `{ status: 1, createdAt: -1 }` | Compound | Status-filtered chronological lists |
| `orders` | `{ "payment.status": 1, createdAt: -1 }` | Compound | Payment-status-filtered chronological lists |
| `orders` | `{ "payment.method": 1, createdAt: -1 }` | Compound | Payment-method-filtered chronological lists |
| `discounts` | `{ discountId: 1 }` | Unique | Generated Discount identity, detail/update/delete lookup, collision protection |
| `discounts` | `{ status: 1 }` | Non-unique | Stored stopped/non-stopped filtering |
| `discounts` | `{ startAt: 1 }` | Non-unique | Scheduled/active/expired date predicates and start-date sorting |
| `discounts` | `{ endAt: 1 }` | Non-unique | Active/expired date predicates |

## Query/index alignment notes

These are descriptions of existing behavior:

- Product and Hamper free-text search uses escaped, unanchored case-insensitive regular expressions over multiple fields; there is no text index for those queries.
- Category has a weighted text index but exposes no search parameter in this server.
- Order search similarly uses regex across four fields, while its individual phone/email indexes are most directly useful for equality/prefix-compatible operations.
- Order price sorting/filtering on `pricing.grandTotal` has no dedicated index.
- Discount title regex search and `createdAt` sorting have no dedicated indexes beyond MongoDB's `_id` tie-breaker.
- Customer list sort on `createdAt` has no explicit Customer created-time index.

No TTL, geospatial, hashed, partial-filter, wildcard, or collation-specific persistent index is declared. Discount's “latest ID” query supplies numeric-ordering collation per query, while its `discountId` index is created without an explicit collation.
