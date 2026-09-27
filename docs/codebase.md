# Codebase Guide

## Repository tree

Generated documentation files are shown alongside the implementation. Build output, dependencies, `.git`, and the secret-bearing `.env` are intentionally omitted.

```text
server/
├── .env.example
├── .gitignore
├── .prettierrc
├── eslint.config.mjs
├── nest-cli.json
├── package.json
├── package-lock.json
├── tsconfig.json
├── tsconfig.build.json
├── README.md
├── scripts/
│   └── migrate-orders-v2.ts
├── src/
│   ├── main.ts
│   ├── app.module.ts
│   ├── app.controller.ts
│   ├── app.service.ts
│   ├── app.controller.spec.ts
│   ├── config/
│   │   ├── configuration.ts
│   │   └── env.validation.ts
│   ├── firebase/
│   │   ├── firebase.module.ts
│   │   ├── firebase.service.ts
│   │   └── storage.service.ts
│   └── modules/
│       ├── auth/
│       │   ├── auth.module.ts
│       │   ├── auth.controller.ts
│       │   ├── auth.service.ts
│       │   ├── auth.e2e-spec.ts
│       │   ├── dto/login.dto.ts
│       │   ├── guards/jwt-auth.guard.ts
│       │   └── strategies/jwt.strategy.ts
│       ├── products/
│       │   ├── products.module.ts
│       │   ├── products.controller.ts
│       │   ├── products.service.ts
│       │   ├── products.service.spec.ts
│       │   ├── product-response.ts
│       │   ├── product-contract.spec.ts
│       │   ├── contracts/product.contract.ts
│       │   ├── dto/
│       │   │   ├── create-product.dto.ts
│       │   │   ├── update-product.dto.ts
│       │   │   ├── product-query.dto.ts
│       │   │   ├── product-query.dto.spec.ts
│       │   │   ├── upload-product-images.dto.ts
│       │   │   └── delete-product-image.dto.ts
│       │   ├── filters/product-exception.filter.ts
│       │   ├── schemas/product.schema.ts
│       ├── categories/
│       │   ├── categories.module.ts
│       │   ├── categories.controller.ts
│       │   ├── categories.service.ts
│       │   ├── categories.service.spec.ts
│       │   ├── dto/
│       │   │   ├── create-category.dto.ts
│       │   │   ├── create-category.dto.spec.ts
│       │   │   └── update-category.dto.ts
│       │   ├── schemas/category.schema.ts
│       ├── orders/
│       │   ├── orders.module.ts
│       │   ├── orders.controller.ts
│       │   ├── orders.service.ts
│       │   ├── orders.service.spec.ts
│       │   ├── create-manual-order.controller.spec.ts
│       │   ├── create-manual-order.service.spec.ts
│       │   ├── dto/
│       │   │   ├── admin-order-query.dto.ts
│       │   │   ├── create-manual-order.dto.ts
│       │   │   ├── create-manual-order.dto.spec.ts
│       │   │   ├── delete-orders-by-customer.dto.ts
│       │   │   ├── update-order-status.dto.ts
│       │   │   └── update-order-status.dto.spec.ts
│       │   ├── enums/order.enum.ts
│       ├── discount/
│       │   ├── discount.module.ts
│       │   ├── discount.controller.ts
│       │   ├── discount.controller.spec.ts
│       │   ├── discount.service.ts
│       │   ├── discount.service.spec.ts
│       │   ├── dto/
│       │   │   ├── create-discount.dto.ts
│       │   │   ├── update-discount.dto.ts
│       │   │   ├── discount-query.dto.ts
│       │   │   ├── discount.dto.spec.ts
│       │   │   └── discount-validation.ts
│       │   ├── enums/discount.enum.ts
│       ├── customers/
│       │   ├── customers.module.ts
│       │   ├── customers.controller.ts
│       │   ├── customers.controller.spec.ts
│       │   ├── customers.service.ts
│       │   ├── customers.service.spec.ts
│       │   ├── schemas/
│       │   │   ├── customer.schema.ts
│       │   │   └── wishlist.schema.ts
│       └── hampers/
│           ├── hampers.module.ts
│           ├── hampers.controller.ts
│           ├── hampers.controller.spec.ts
│           ├── hampers.service.ts
│           ├── hampers.service.spec.ts
│           ├── hamper-response.ts
│           ├── interfaces/hamper.interface.ts
│           ├── schemas/hamper.schema.ts
│           ├── dto/
│           │   ├── create-hamper.dto.ts
│           │   ├── update-hamper.dto.ts
│           │   ├── hamper-query.dto.ts
│           │   └── responses/
│           │       ├── hamper-summary.dto.ts
│           │       └── hamper-detail.dto.ts
│           ├── mappers/hamper.mapper.ts
│           ├── mappers/hamper.mapper.spec.ts
│           ├── validation/hamper-exception.filter.ts
├── test/
│   ├── app.e2e-spec.ts
│   └── jest-e2e.json
└── docs/
    ├── README.md
    ├── architecture.md
    ├── codebase.md
    ├── authentication.md
    ├── api-reference.md
    ├── database-schema.md
    ├── workflows.md
    ├── firebase.md
    ├── environment.md
    ├── indexes.md
    ├── validation.md
    ├── error-handling.md
    ├── diagrams.md
    └── modules/
        ├── ORDER_MIGRATION_V2.md
        └── PRODUCT_MODULE.md
```

## Top-level and shared folders

| Path | Purpose |
| --- | --- |
| `src/main.ts` | Runtime bootstrap: middleware, global validation, CORS, Swagger, and listener. |
| `src/app.module.ts` | Root dependency graph, global configuration, MongoDB connection, and feature imports. |
| `src/app.controller.ts`, `app.service.ts` | Root `GET /` returning the literal `Hello World!`. |
| `src/config/` | Maps environment variables to nested config keys and validates startup environment with Joi. |
| `src/firebase/` | Firebase Admin application/bucket and the product/category object-storage operations. |
| `src/modules/` | Feature-local modules, controllers, services, DTOs, schemas, guards, filters, mappers, interfaces, and tests. |
| `scripts/` | Manual order document v2 migration; reads `MONGODB_URI` directly. |
| `test/` | Root e2e test and Jest e2e configuration. Feature tests primarily live beside source. |
| `docs/modules/` | Pre-existing module/migration documentation; not runtime code. |
| `dist/` | Generated Nest build output; deleted before each CLI build. |

There is no `common/`, `shared/`, repository, middleware class, or utility folder. Shared behavior is limited to root configuration, Firebase services, the Auth guard/strategy, and feature-imported Product schemas/contracts.

## Feature modules

### Auth

**Purpose:** issue dashboard bearer tokens only to a trusted upstream caller and validate those tokens.

| Type | Classes/files | Responsibility |
| --- | --- | --- |
| Controller | `AuthController` | `POST /auth/login`, guarded `GET /auth/me`, Swagger contract |
| Service | `AuthService` | Constant-time issuer-secret check, email normalization, JWT signing |
| DTO | `LoginDto` | Trim/lowercase and validate email |
| Guard | `JwtAuthGuard` | Passport `auth:jwt` adapter |
| Strategy | `JwtStrategy` | Extract bearer token, verify secret/expiry, map payload to request user |
| Imports | `PassportModule`, async `JwtModule` | Passport execution and JWT signing configuration |

There is no database model or provider for administrators, sessions, or OTPs. See [Authentication](./authentication.md).

### Products

**Purpose:** authenticated dashboard CRUD, filtering/statistics, and Firebase image object operations.

| Type | Files | Responsibility |
| --- | --- | --- |
| Controller | `ProductsController` | Eight guarded routes, multipart file rules, success wrapping, Product filter |
| Service | `ProductsService` | Mongo filters/pagination/stats/CRUD, ObjectId checks, duplicate-key mapping |
| Schema | `Product`, embedded image/variant/attribute/customization/SEO/rating schemas | `products` document shape and indexes |
| DTOs | Create/update/query/upload/delete-image DTOs | JSON/query/form/path validation inputs |
| Contract | `product.contract.ts` | TypeScript data, pagination, response, upload, and error interfaces |
| Filter | `ProductExceptionFilter` | Product-specific error envelope and status-to-code mapping |
| Helper | `productResponse` | Product-specific success envelope |
| Imports | `FirebaseModule`, Product model | Storage and Mongo access |

`ProductsModule` exports nothing. Categories, Customers, and Hampers independently register the same Product schema when they need Product data.

### Categories

**Purpose:** authenticated Category hierarchy CRUD, counts derived from Products, one-level child population, and Category image upload.

| Type | Files | Responsibility |
| --- | --- | --- |
| Controller | `CategoriesController` | Seven guarded routes and single-file Multer validation |
| Service | `CategoriesService` | CRUD, parent/children synchronization, product counts, image URL persistence |
| Schema | `Category`, `CategoryImage`, `CategorySeo` | `categories` shape and indexes |
| DTOs | `CreateCategoryDto`, `UpdateCategoryDto` | Category/SEO/hierarchy input validation |
| Imports | Firebase, Category model, Product model | Storage, Category persistence, and Product count aggregation |

Hierarchy levels are supplied by the caller and stored as given. The service synchronizes direct parent/child IDs but does not calculate levels, validate referenced Category existence, detect cycles, or use transactions. On delete it clears `parent` on direct children; the implementation issues that same update twice and does not remove the deleted ID from its own parent's `children` array.

### Orders

**Purpose:** guarded admin listing/detail/count/deletion/status updates and creation of offline/manual order snapshots.

| Type | Files | Responsibility |
| --- | --- | --- |
| Controller | `OrdersController` | Seven guarded routes |
| Service | `OrdersService` | Native Mongo access, index initialization, pricing/payment checks, order number/hash creation, filters, legacy read normalization, status timeline updates |
| DTOs | Manual-order nested DTOs, admin list query, status update, customer-name delete | Input contract |
| Enums | `OrderStatus`, `PaymentMethod`, `PaymentStatus` | Allowed values |
| Persistence | Native `orders` collection | No Mongoose Order schema/model is registered in this application |

The service supports reading legacy item/payment shapes while all new manual writes use v2 `variantSnapshot` items. `scripts/migrate-orders-v2.ts` performs an optional persistent rewrite. See [Database schema](./database-schema.md) and [Workflows](./workflows.md).

### Discount

**Purpose:** guarded promotion CRUD and time-derived status management.

| Type | Files | Responsibility |
| --- | --- | --- |
| Controller | `DiscountController` | Seven guarded routes |
| Service | `DiscountService` | Native Mongo operations, sequential IDs, date-derived status, stop/resume, optimistic concurrent update retry, index initialization |
| DTOs | Create/update/query plus two custom constraints | Input, cross-field percentage/date checks |
| Enums | `DiscountMode`, `DiscountType`, `DiscountStatus` | Allowed values |
| Persistence | Native `discounts` collection | No Mongoose Discount schema/model |

Stored non-stopped status is not continuously updated. List/detail responses derive current `ACTIVE`, `SCHEDULED`, or `EXPIRED` from dates; `STOPPED` always overrides dates.

### Customers

**Purpose:** read-only admin customer listing and populated wishlist detail.

| Type | Files | Responsibility |
| --- | --- | --- |
| Controller | `CustomersController` | Two guarded routes under `/admin/customers` |
| Service | `CustomersService` | Customer field projection, order-array count, batched Wishlist lookup/population |
| Schemas | `Customer`, `Wishlist` | Collections and uniqueness/reference definitions |
| Imports | Customer, Wishlist, Product models | Mongo access and Product population |

There are no customer mutation or wishlist mutation DTOs/routes. `ordersCount` is `customer.orders.length`; the service does not count the `orders` collection.

### Hampers

**Purpose:** authenticated hamper CRUD/listing with reusable Product references and mapped dashboard response DTOs.

| Type | Files | Responsibility |
| --- | --- | --- |
| Controller | `HampersController` | Five guarded routes, Hamper response/filter boundary |
| Service | `HampersService` | CRUD/filtering, referenced Product existence checks, detail population |
| Schema | `Hamper` plus embedded image/customization/item | `hampers` shape and indexes |
| DTOs | Create/update/query and response classes | Input validation and Swagger/output mapping types |
| Mapper | `toHamperSummaryDto`, `toHamperDetailDto` | Convert lean/doc values; rename stored `products` to detail response `items` |
| Filter/helper | `HamperExceptionFilter`, `hamperResponse` | Feature error/success envelopes |
| Imports | Hamper and Product models | Persistence and Product validation/population |

List responses do not populate Product records. Detail/create/update responses do; create/update perform a second `findOne` after the write. Status activation is simply a partial update of `status` to `active`.

### Firebase

**Purpose:** wrap the Firebase Admin app and bucket, expose storage behavior to Product and Category modules.

- `FirebaseService` reuses the first existing Admin app or initializes one with service-account credentials.
- `StorageService` validates filenames, writes create-only objects with Firebase download tokens, returns URL/path, and deletes validated Product paths.
- Only `StorageService` is exported from the module; `FirebaseService` stays internal.

See [Firebase](./firebase.md).

## Tests and what they establish

- Unit tests cover query composition, validation/defaults, error cases, response mapping, index initialization, manual-order monetary rules, legacy-order normalization, and hierarchy/wishlist behavior.
- Auth has an application-level e2e test using overridden Config/JWT providers.
- Root has unit and e2e tests for `Hello World!`.
- Multipart integration with a real Firebase bucket and live MongoDB integration are not exercised by the repository tests.
- `tsconfig.build.json` excludes all `*.spec.ts`, `test`, and `dist` from production compilation.

### Verification status on 28 September 2026

`npm run build` succeeds. `npm test -- --runInBand` currently reports 17 passing/2 failing suites and 169 passing/4 failing tests. The failures are existing source/spec drift:

- three `CategoriesService` tests expect a different create/update/delete call shape than the current service (including removal from a former parent's `children` array, while the implementation repeats the direct-child `parent: null` update);
- one manual Order test mock does not implement the `listIndexes().toArray()` call now made by `OrdersService.onModuleInit`.

The documentation describes current service code, not the stale failing expectations.

## Build and style configuration

- Nest CLI source root is `src`; it deletes `dist` before building.
- TypeScript emits declarations and source maps to `dist`, with decorator metadata enabled.
- Jest unit tests use `src` as root and `ts-jest`; e2e uses the separate config in `test/`.
- ESLint uses type-aware TypeScript rules plus Prettier. `npm run lint` includes `--fix`.
- Prettier uses single quotes and trailing commas.
