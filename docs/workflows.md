# Workflows and Data Flow

## Data flow between layers

### Mongoose-backed feature

```mermaid
flowchart LR
    Client -->|HTTP + bearer| Controller
    Controller -->|validated DTO| Service
    Service -->|Mongoose query| Model
    Model --> Mongo[(MongoDB)]
    Mongo --> Model --> Service
    Service --> Controller
    Controller -->|direct or envelope/mapped DTO| Client
```

Products, Categories, Customers/Wishlists, and Hampers use this path. Model providers are registered in each feature module with `MongooseModule.forFeature`.

### Native-collection feature

```mermaid
flowchart LR
    Client --> Controller --> Service
    Service -->|Connection.collection| Native[MongoDB native collection]
    Native --> Mongo[(orders / discounts)]
    Mongo --> Native --> Service --> Controller --> Client
```

Orders and Discounts bypass Mongoose schemas. DTOs validate request inputs, and service code constructs documents and cross-field rules.

### Storage-integrated feature

```mermaid
flowchart LR
    Client -->|multipart| Controller
    Controller -->|Multer validated file| StorageService
    StorageService --> Firebase[(Firebase bucket)]
    Firebase -->|download URL + path| StorageService
    StorageService --> Controller
    Controller --> Client
```

Category upload adds a service/Mongo update after Firebase upload. Product upload only returns metadata for a later Product write.

## Product creation workflow

Product creation with images is intentionally a two-request workflow.

```mermaid
sequenceDiagram
    actor Admin
    participant Products as ProductsController
    participant Storage as StorageService
    participant Firebase
    participant Service as ProductsService
    participant Mongo

    Admin->>Admin: Generate 10-character alphanumeric productId
    Admin->>Products: POST /products/images (productId + files)
    Products->>Products: JWT, Multer, DTO validation
    Products->>Storage: uploadImage for every file (Promise.all)
    Storage->>Firebase: create product_images/productId/originalFilename
    Firebase-->>Storage: stored object
    Storage-->>Products: download URL + object path
    Products-->>Admin: Product envelope with images[]
    Admin->>Products: POST /products with same productId and image URLs
    Products->>Service: CreateProductDto
    Service->>Mongo: ProductModel.create(dto)
    Mongo-->>Service: Product document
    Service-->>Admin: Product success envelope
```

Detailed behavior:

1. The caller should generate the Product ID when images must be uploaded before the Product exists. It must be exactly ten alphanumeric characters.
2. `POST /products/images` permits up to 20 files, each at most 10 MiB and with both an allowed extension and MIME type.
3. `StorageService` preserves each basename as the Firebase filename and uses a create-only generation precondition. Duplicate names under the same Product ID return 409.
4. Files upload concurrently through `Promise.all`. The implementation has no rollback if some uploads finish before another upload fails.
5. The returned URL is copied into `CreateProductDto.images`; the returned path is used only for explicit storage deletion.
6. `ProductsService.create` lets Mongoose cast/default/validate and maps duplicate-key writes to 409.

If `productId` is omitted from Product creation, the schema generates one. That path is suitable when the caller does not need a pre-existing folder ID. The generated ID uses `Math.random`, whereas Order numbers/secrets use cryptographic random bytes.

### Product update and image removal

- Upload new objects first through `POST /products/images` using the existing Product's `productId`.
- Send the complete desired `images` array to `PATCH /products/:id`; arrays are replaced as supplied.
- Call `DELETE /products/images` with each removed object's path separately.
- These steps are independent. The server does not coordinate them in a transaction, infer object paths from URLs, or roll back either side.
- `DELETE /products/:id` deletes only MongoDB data. Firebase Product objects, Wishlist IDs, and Hamper IDs are untouched.

### Product discovery for administration

`GET /products` is also the Product-selection/search surface for other dashboard tasks. It combines pagination, search, Category/status/availability/featured/price filters, and sorting. There are no special “featured products” or “search products for hamper” routes.

## Category workflow

```mermaid
sequenceDiagram
    actor Admin
    participant Controller as CategoriesController
    participant Service as CategoriesService
    participant Categories as categories
    participant Products as products
    participant Firebase

    Admin->>Controller: POST /categories
    Controller->>Service: CreateCategoryDto
    Service->>Categories: insert Category
    opt parent supplied
        Service->>Categories: add new ID to parent.children
    end
    opt children supplied
        Service->>Categories: set children.parent to new ID
    end
    Service->>Products: count documents by category
    Service-->>Admin: Category + productCount
    Admin->>Controller: POST /categories/image/:id
    Controller->>Service: image file
    Service->>Categories: verify Category exists
    Service->>Firebase: create category image object
    Service->>Categories: set image.url
    Service-->>Admin: message + image URL
```

The caller supplies `level`; the service does not derive it from parent depth. Create/update synchronize direct links but do not validate Category existence/cycles or run a MongoDB transaction.

Category listing calculates Product counts from the current Product documents. Deleting a Category clears the `parent` field on direct children but does not reassign/delete Products, delete the image object, or remove the deleted ID from a former parent's child array.

## Manual Order creation workflow

The implemented Order flow is an administrator creating an offline/manual Order. It is not a public guest checkout endpoint, even though the Order carries a guest customer snapshot.

```mermaid
sequenceDiagram
    actor Admin
    participant Controller as OrdersController
    participant Pipe as ValidationPipe
    participant Service as OrdersService
    participant Mongo as orders collection

    Admin->>Controller: POST /orders/manual + bearer JWT
    Controller->>Pipe: CreateManualOrderDto
    Pipe-->>Controller: transformed nested DTO/defaults
    Controller->>Service: createManualOrder(dto)
    Service->>Service: canonicalize every item to variantSnapshot
    Service->>Service: convert all monetary values to paise
    Service->>Service: validate items, subtotal, discount, grand total
    Service->>Service: validate/derive payment split and paidAt
    loop up to 10 order-number attempts
        Service->>Service: generate Kolkata date + random suffix and private hashes
        Service->>Mongo: insertOne(order)
        alt orderNumber duplicate
            Mongo-->>Service: duplicate key
        else inserted
            Service->>Mongo: findOne with private projection
            Mongo-->>Service: created order
            Service-->>Admin: 201 created order
        end
    end
```

### Item snapshots

Preferred input supplies a `variantSnapshot`; legacy fields are accepted only for transition. The service stores only:

```text
items[]
├── variantSnapshot
│   ├── sku
│   ├── name
│   ├── price
│   ├── attributes
│   └── imageUrl? 
├── quantity
└── subtotal
```

The service does not load Products, check current Product/Variant availability, or calculate current catalog prices. It validates consistency of the provided snapshot and totals. This preserves manual order data independently of future Product changes.

### Pricing

All arithmetic is converted to integer paise and rejected if a value has more than two decimal places, is negative/non-finite, overflows a safe integer, or violates:

```text
item.subtotal = item.quantity × item.variantSnapshot.price
pricing.subtotal = Σ item.subtotal
pricing.grandTotal = pricing.subtotal − pricing.discount + pricing.shippingFee
```

When `appliedDiscount` exists, amount discounts use its rupee value and percentage discounts use rounded paise: `round(subtotalPaise × value / 100)`. The snapshot is not checked against the `discounts` collection.

### Payment derivation

| Method | `onlineAmount` | `codAmount` |
| --- | --- | --- |
| `cod` | 0 | Grand total |
| `online` | Grand total | 0 |
| `upi` | Grand total | 0 |
| `partial_cod` | Required positive request amount | Required positive request amount; both must sum to total |

`merchantOrderId` defaults to `orderNumber`. Paid payments without `paidAt` receive creation time. A supplied `paidAt` is accepted only for paid/refunded status.

### Order number, private hashes, and idempotency reality

An Order number is `ORD-YYYYMMDD-XXXXXXXXXXXX`, with the date calculated in `Asia/Kolkata` and the suffix from six cryptographically random bytes. Only collisions on `orderNumber` are retried.

The service also stores:

- `accessTokenHash`: SHA-256 of random bytes;
- `idempotencyKeyHash`: SHA-256 of different random bytes;
- `requestFingerprint`: SHA-256 of a canonical key-sorted representation of the DTO.

The first two raw secrets are discarded. No request header supplies a key, no lookup compares any of these fields, and none is returned. Therefore repeated identical requests create separate Orders; there is no operational idempotency or Order access-token system in this server.

### Authenticated vs guest Order association

- The route caller is authenticated by the admin JWT.
- The Order customer body is a guest/manual name/phone/email snapshot.
- The JWT identity is not stored on the Order.
- No Customer ObjectId is stored or appended to `Customer.orders`.
- No authenticated-customer or public guest checkout controller exists.

### Status workflow

```mermaid
flowchart LR
    Any[Current Order status] -->|PATCH with any OrderStatus enum| Next[Any requested status]
    Next --> Timeline{Different from current and last timeline?}
    Timeline -->|Yes| Append[Append status + timestamp]
    Timeline -->|No| Keep[Keep timeline]
    Any -->|paymentStatus only| Payment[Update payment.status; do not touch timeline]
    Payment -->|paid and paidAt missing| PaidAt[Set paidAt once]
```

No transition rules restrict pending/confirmed/shipped/delivered/cancelled/failed/returned/refunded. Order and payment statuses can be updated together. Confirmation is represented by setting `status: confirmed`; there is no separate confirm endpoint.

### Legacy Order migration/read flow

Read endpoints normalize old items and missing payment fields without writing them. `scripts/migrate-orders-v2.ts` can perform a dry run or apply persistent conversion:

1. Connect using `MONGODB_URI`.
2. Stop if duplicate Order numbers exist.
3. Reconstruct snapshots from historical fields and, where needed, current Products.
4. Do not rewrite an unresolved item array; report unresolved items. Independent payment backfills for that Order can still be applied.
5. Do not guess missing partial-COD splits; report them.
6. Preserve Order number, transaction ID, timeline, and timestamps.
7. With `--apply`, update documents and create Order indexes.

Deployment/rollback instructions are retained in `docs/modules/ORDER_MIGRATION_V2.md`.

## Hamper workflow

```mermaid
sequenceDiagram
    actor Admin
    participant Products as GET /products
    participant Hampers as HampersController
    participant Service as HampersService
    participant ProductModel as Product model
    participant HamperModel as Hamper model

    Admin->>Products: Search/filter Products
    Products-->>Admin: Product ObjectIds and display data
    Admin->>Hampers: POST /admin/hampers with products[]
    Hampers->>Service: CreateHamperDto
    Service->>ProductModel: count distinct supplied IDs
    alt every Product exists
        Service->>HamperModel: create embedded refs/quantities/customization
        HamperModel-->>Service: stored Hamper
        Service->>HamperModel: re-read and populate lightweight Products
        Service-->>Hampers: populated detail
        Hampers-->>Admin: mapped detail envelope (`items`)
    else invalid/missing Product
        Service-->>Admin: 400
    end
```

- Hampers reuse live Product references; they do not copy Product name/price/images at write time.
- Each item stores Product ObjectId, quantity, and per-item customization booleans.
- Hamper `pricing` is independently supplied and not calculated from Products.
- Detail population selects Product ID, business ID, name, images, price, status, and availability.
- List responses are lightweight and do not populate Products.
- `PATCH /admin/hampers/:id` with `status: active` performs activation. There is no dedicated route or transition check.
- Images are URL metadata only. No Hamper Firebase workflow exists in this server.

## Customer and Wishlist workflow

```mermaid
sequenceDiagram
    actor Admin
    participant Controller as CustomersController
    participant Service as CustomersService
    participant Customers as customers
    participant Wishlists as wishlists
    participant Products as products

    Admin->>Controller: GET /admin/customers
    Controller->>Service: findAll()
    Service->>Customers: select identity, orders, timestamps; sort newest
    Customers-->>Service: Customer rows
    Service->>Wishlists: one query for all Customer IDs
    Wishlists->>Products: populate products with dashboard projection
    Products-->>Service: populated arrays
    Service->>Service: map by customer ID and count arrays
    Service-->>Admin: Customers + ordersCount + wishlistCount + wishlist
```

For a single Wishlist, Customer and Wishlist queries run concurrently after ObjectId validation. A valid Customer without a Wishlist receives an empty Product array. A Wishlist without a valid Customer is not returned because Customer existence controls 404.

The module is deliberately read-only. Customer creation/authentication and Wishlist mutations must be performed by another application or service; their implementation is not present here.

## Discount workflow

1. Create validates the time/value and generates the next `DISC-NNNN` from the greatest existing numeric ID.
2. Initial status is derived from request-time dates.
3. Lists optionally filter by current time and always recalculate each returned status.
4. Edit accepts only business fields and uses optimistic matching of the old validation fields; it retries concurrent changes up to ten times.
5. Stop atomically writes `STOPPED`, overriding dates in all response calculations.
6. Resume atomically writes `SCHEDULED`, `EXPIRED`, or `ACTIVE` based on dates at that instant.
7. Delete removes the document permanently; existing Order discount snapshots are unaffected.

## Cleanup behavior summary

| Operation | Automatic cleanup actually performed |
| --- | --- |
| Delete Product | Product document only |
| Delete Product image | Exact Firebase Product object only; Product array unchanged |
| Replace Product images array | MongoDB array only; Firebase objects unchanged |
| Delete Category | Category document; sets direct children `parent` to null (same update issued twice) |
| Replace Category image | Upload new object and replace URL only; old object unchanged |
| Delete Category | Firebase image and Product category refs unchanged |
| Delete Hamper | Hamper document only; Products/images unchanged |
| Delete Customer/ Wishlist | No endpoints exist |
| Delete Discount | Discount only; Order snapshots unchanged |
| Delete Order | Order document only |

No scheduled orphan cleanup or cross-collection cascade is implemented.
