# Architecture

## High-level architecture

The application is a single NestJS process using the Express adapter. Controllers define HTTP transport behavior, DTOs validate external input, services contain application logic, and persistence is split between Mongoose models and native MongoDB collection calls. Firebase Storage is accessed only through `StorageService`.

```mermaid
flowchart LR
    Admin[Dashboard / trusted auth function] -->|HTTP| Express[Express + cookie-parser + CORS]
    Express --> Pipe[Global ValidationPipe]
    Pipe --> Guard[JwtAuthGuard where declared]
    Guard --> Controllers[Controllers]
    Controllers --> Services[Feature services]
    Services --> Models[Mongoose models]
    Services --> Native[Native MongoDB collections]
    Models --> Mongo[(MongoDB)]
    Native --> Mongo
    Controllers --> Storage[StorageService]
    Services --> Storage
    Storage --> Firebase[(Firebase Storage bucket)]
```

### Layer responsibilities

| Layer | Concrete implementation |
| --- | --- |
| Bootstrap | `main.ts` creates `AppModule`, installs cookie parsing and the global validation pipe, configures CORS and Swagger, then listens on all interfaces. |
| Configuration | Global `ConfigModule` loads `configuration.ts` and validates process environment through Joi before dependent providers initialize. |
| Authentication | `AuthService` validates a trusted issuer header and signs JWTs. Passport's `JwtStrategy` validates bearer tokens; `JwtAuthGuard` applies it to routes. |
| Controllers | Bind routes, guards, filters, Swagger metadata, multipart interceptors, and service calls. Products/Hampers additionally wrap successful responses. |
| DTOs | `class-validator` and `class-transformer` enforce request shape before controller methods execute. |
| Services | Build database queries, enforce cross-field/business checks, map storage results, and throw Nest HTTP exceptions. |
| Mongoose models | Products, Categories, Customers, Wishlists, and Hampers use schema classes registered in their feature modules. |
| Native collections | Orders and Discounts call `Connection.collection(...)` directly. Their services create required indexes during module initialization. |
| Firebase | `FirebaseService` owns the Admin app/bucket. `StorageService` writes and deletes objects. |

There are no repository classes, event bus, background job system, cache, global serializer interceptor, global exception filter, or global route prefix in this codebase.

## Application startup sequence

```mermaid
sequenceDiagram
    participant Node
    participant Nest as NestFactory
    participant Config as ConfigModule/Joi
    participant Mongo as Mongoose/MongoDB
    participant Features as Feature modules
    participant Init as OnModuleInit services
    participant HTTP as Express listener

    Node->>Nest: bootstrap()
    Nest->>Config: create AppModule and load .env
    Config->>Config: validate required variables/defaults
    Nest->>Mongo: MongooseModule.forRootAsync(database.uri)
    Mongo-->>Nest: default Connection provider
    Nest->>Features: instantiate controllers/services/models
    Nest->>Nest: install cookieParser and ValidationPipe
    Nest->>Nest: configure CORS and Swagger /api/docs
    Nest->>Init: app.listen triggers application initialization
    Init->>Mongo: OrdersService inspects/creates orders indexes
    Init->>Mongo: DiscountService creates discounts indexes
    Init->>HTTP: listen(PORT or 5000, 0.0.0.0)
```

Detailed sequence:

1. Node executes `bootstrap()` in `src/main.ts`.
2. `NestFactory.create(AppModule)` constructs the module graph.
3. `ConfigModule.forRoot` loads `.env` using Nest Config defaults, maps it through `configuration`, and applies `envValidationSchema`. Invalid or missing required configuration aborts startup.
4. `MongooseModule.forRootAsync` injects `ConfigService` and opens the default MongoDB connection using `database.uri`.
5. Feature modules register controllers, services, and Mongoose model providers. `FirebaseModule` is instantiated only through modules that import it; Firebase Admin reuses `getApps()[0]` if one already exists.
6. After Nest application construction, Express receives `cookieParser()` and one global `ValidationPipe` with `whitelist`, `transform`, and `forbidNonWhitelisted` enabled.
7. CORS accepts the two hard-coded browser origins plus origin-less clients, with credentials enabled.
8. Swagger generates a document from decorators and registers Swagger UI at `/api/docs`.
9. `app.listen` initializes the application lifecycle. `OrdersService.onModuleInit` lists current `orders` indexes and creates missing definitions; `DiscountService.onModuleInit` issues four idempotent `createIndex` calls for `discounts`.
10. After successful initialization, the HTTP server binds to `0.0.0.0` on `Number(process.env.PORT) || 5000`.

## Dependency injection and module graph

`ConfigModule` is global. `MongooseModule.forRootAsync` provides the default `Connection` globally through Nest's imported dynamic module. Feature model tokens are local to modules that call `MongooseModule.forFeature`; modules repeat Product registration where they need the Product model rather than importing `ProductsModule`.

```mermaid
graph TD
    App[AppModule]
    Config[ConfigModule global]
    Mongoose[MongooseModule root connection]
    Auth[AuthModule]
    Products[ProductsModule]
    Categories[CategoriesModule]
    Orders[OrdersModule]
    Discount[DiscountModule]
    Customers[CustomersModule]
    Hampers[HampersModule]
    Firebase[FirebaseModule]
    JWT[JwtModule + PassportModule]
    PModel[Product model]
    CModel[Category model]
    CuModel[Customer/Wishlist models]
    HModel[Hamper model]

    App --> Config
    App --> Mongoose
    App --> Auth
    App --> Products
    App --> Categories
    App --> Orders
    App --> Discount
    App --> Customers
    App --> Hampers
    Auth --> JWT
    Products --> Firebase
    Products --> PModel
    Categories --> Firebase
    Categories --> CModel
    Categories --> PModel
    Customers --> CuModel
    Customers --> PModel
    Hampers --> HModel
    Hampers --> PModel
    Orders --> Mongoose
    Discount --> Mongoose
```

### Module composition

| Module | Controllers | Providers | Imports/model registrations | Exports |
| --- | --- | --- | --- | --- |
| `AppModule` | `AppController` | `AppService` | Global Config, root Mongoose connection, all feature modules | None |
| `AuthModule` | `AuthController` | `AuthService`, `JwtStrategy` | `PassportModule`, async `JwtModule` | None |
| `ProductsModule` | `ProductsController` | `ProductsService` | `FirebaseModule`, Product model | None |
| `CategoriesModule` | `CategoriesController` | `CategoriesService` | `FirebaseModule`, Category and Product models | None |
| `OrdersModule` | `OrdersController` | `OrdersService` | Uses injected root `Connection`; no explicit imports | None |
| `DiscountModule` | `DiscountController` | `DiscountService` | Uses injected root `Connection`; no explicit imports | None |
| `CustomersModule` | `CustomersController` | `CustomersService` | Customer, Wishlist, and Product models | None |
| `HampersModule` | `HampersController` | `HampersService` | Hamper and Product models | None |
| `FirebaseModule` | None | `FirebaseService`, `StorageService` | Global Config is available implicitly | `StorageService` |

`JwtAuthGuard` is referenced directly by controllers and has no state/dependencies. It is not registered as a global guard. No feature service is exported, so dependencies do not flow through feature modules.

## HTTP request lifecycle

The effective lifecycle for a guarded JSON route is:

```mermaid
flowchart TD
    A[HTTP request] --> B[Express CORS and cookie-parser]
    B --> C[Route match]
    C --> D[JwtAuthGuard / Passport JWT]
    D -->|invalid| U[401 response]
    D -->|valid| E[Global ValidationPipe]
    E -->|invalid/unknown field| V[400 response]
    E --> F[Controller method]
    F --> G[Service]
    G --> H[(MongoDB and/or Firebase)]
    H --> G
    G --> F
    F --> I{Feature wrapper/filter?}
    I --> J[JSON response]
```

Nest guard and pipe execution are framework-managed. Multipart routes also pass through Multer's `FileInterceptor`/`FilesInterceptor`, which enforces file count/size/type before controller logic.

### Real example: filtered Product list

1. `GET /products?page=2&limit=10&isFeatured=false` matches `ProductsController.findAll`.
2. `JwtAuthGuard` extracts and verifies the bearer JWT.
3. `ValidationPipe` creates `ProductQueryDto`: numeric strings become numbers, `false` becomes boolean `false`, and defaults fill `sortBy=createdAt`, `sortOrder=desc`.
4. `ProductsService.findAll` builds one MongoDB filter and runs `find` and `countDocuments` concurrently.
5. Controller calls `productResponse`, producing `{ success, timestamp, data: { products, pagination } }`.
6. `ProductExceptionFilter` formats any controller/service/framework exception into the Product error envelope.

### Real example: Category image upload

1. `POST /categories/image/:id` is JWT guarded.
2. `FileInterceptor('image')` accepts one JPG/JPEG/PNG/GIF/WEBP file of at most 10 MiB.
3. Controller rejects a missing file.
4. `CategoriesService` validates the Category ObjectId and verifies that the category exists.
5. `StorageService` writes `category_images/{categoryId}/{originalFilename}` with create-only preconditions.
6. The Category document is updated with only `{ image: { url } }`; the Firebase object path is not stored in MongoDB.
7. The route returns `{ message, image }` using Nest's default response handling.

## Response boundaries

- Products and Hampers use feature-specific success envelopes with `success: true`, an ISO timestamp, and `data`.
- Products and Hampers also install controller-scoped catch-all filters that convert exceptions to their own error envelopes.
- Auth, Categories, Orders, Discounts, Customers, and `/` return controller/service values directly and use Nest's default exception response shape.
- No response DTO serialization interceptor strips fields. Field selection/projection and explicit mappers provide response shaping.
- Orders explicitly project out `accessTokenHash`, `idempotencyKeyHash`, and `requestFingerprint` for create/read/update responses. Deletion does not return the document.

See [Error handling](./error-handling.md) for exact formats.

## Persistence architecture

| Style | Collections | Consequence |
| --- | --- | --- |
| Mongoose schemas/models | `products`, `categories`, `customers`, `wishlists`, `hampers` | Schema casting/defaults/validators and schema-declared indexes apply. |
| Native `Connection.collection` | `orders`, `discounts` | Documents are constructed explicitly in services; DTO/service logic provides validation and services create indexes at startup. |

There is no transaction/session use in the codebase. Multi-document Category relationship synchronization and Firebase-plus-Mongo operations are sequential operations, not atomic transactions.

## External integrations

| Integration | Initialization | Usage |
| --- | --- | --- |
| MongoDB | `MongooseModule.forRootAsync` in `AppModule` | All persistent business data; requires read/write/index permissions. |
| Firebase Admin/Storage | `FirebaseService`, lazily created when Firebase-dependent module providers instantiate | Product and Category image objects and download URLs. |
| Passport JWT | `AuthModule` and `JwtStrategy` | Bearer token validation on guarded routes. |
| Swagger | `main.ts` | Generated OpenAPI document and UI at `/api/docs`. |
| cookie-parser | `main.ts` | Parses cookies into Express request state, although current authentication reads only the Authorization header. |

There is no Nodemailer, email provider, SMS provider, Firebase Authentication SDK use, payment gateway SDK, analytics, or queue integration in this repository.

## Deployment assumptions

- A Node.js runtime capable of the compiled ES2023 output is required; `package.json` does not declare an `engines` constraint.
- `npm run build` emits `dist/`; production starts with `node dist/main.js` (`start` and `start:prod` are identical).
- All required environment values must exist at process start. Nest Config loads `.env` by default when present.
- MongoDB must be reachable before application initialization and the credential must permit listing/creating indexes as well as collection CRUD.
- Firebase service-account credentials and an existing bucket are required even if only non-upload routes are intended, because Product/Category modules instantiate Firebase providers during application construction.
- The platform must expose the selected `PORT`; the server listens on all interfaces.
- Browser clients must originate from one of the two hard-coded CORS origins. Non-browser/origin-less requests are permitted.
- There are no Docker, health-check, reverse-proxy, TLS, process-manager, migration-on-deploy, or graceful-shutdown definitions in this repository.
- Order v2 migration is manual via `npx ts-node scripts/migrate-orders-v2.ts [--apply]`; it is not run by application startup.
