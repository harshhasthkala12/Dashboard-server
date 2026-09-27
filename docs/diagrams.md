# Diagrams

This file consolidates the main diagrams. Narrative explanations and precise contracts are in the linked documents.

## Architecture overview

```mermaid
flowchart TB
    Client[Dashboard client / trusted auth function]
    HTTP[Express NestJS process]
    Cross[CORS + cookie-parser]
    Pipe[Global ValidationPipe]
    Guard[Route JwtAuthGuard]
    Controllers[Feature controllers]
    Services[Feature services]
    Mongoose[Mongoose models]
    Native[Native collection access]
    Mongo[(MongoDB)]
    Storage[StorageService]
    Firebase[(Firebase Storage)]

    Client --> HTTP --> Cross --> Pipe --> Guard --> Controllers --> Services
    Services --> Mongoose --> Mongo
    Services --> Native --> Mongo
    Controllers --> Storage --> Firebase
    Services --> Storage
```

See [Architecture](./architecture.md).

## Module dependency graph

```mermaid
graph TD
    App[AppModule] --> Config[ConfigModule global]
    App --> DB[Mongoose root connection]
    App --> Auth[AuthModule]
    App --> Products[ProductsModule]
    App --> Categories[CategoriesModule]
    App --> Orders[OrdersModule]
    App --> Discounts[DiscountModule]
    App --> Customers[CustomersModule]
    App --> Hampers[HampersModule]
    Auth --> Passport[PassportModule]
    Auth --> JWT[JwtModule]
    Products --> Firebase[FirebaseModule]
    Categories --> Firebase
    Products --> ProductModel[Product model]
    Categories --> ProductModel
    Categories --> CategoryModel[Category model]
    Customers --> ProductModel
    Customers --> CustomerModels[Customer + Wishlist models]
    Hampers --> ProductModel
    Hampers --> HamperModel[Hamper model]
    Orders --> DB
    Discounts --> DB
```

No feature module exports its service/model. Firebase exports only `StorageService`.

## Request lifecycle

```mermaid
flowchart TD
    Request[HTTP request] --> Cookie[cookie-parser]
    Cookie --> Cors[CORS middleware]
    Cors --> Route[Nest route]
    Route --> Guard{JWT guard declared?}
    Guard -->|Yes| Verify[Passport JwtStrategy]
    Verify -->|failure| Unauthorized[401]
    Verify -->|success| Validate[Global ValidationPipe]
    Guard -->|No| Validate
    Validate -->|invalid| Bad[400]
    Validate --> Controller[Controller]
    Controller --> Service[Service]
    Service --> Persistence[(MongoDB / Firebase)]
    Persistence --> Service --> Controller
    Controller --> Format{Product/Hamper?}
    Format -->|Yes| Envelope[Feature envelope/filter]
    Format -->|No| Default[Nest direct/default response]
    Envelope --> Response[HTTP response]
    Default --> Response
```

## Authentication sequence

```mermaid
sequenceDiagram
    participant Trusted as Trusted upstream auth function
    participant Login as POST /auth/login
    participant Auth as AuthService
    participant JWT as JwtService
    participant Dashboard
    participant Guard as JwtAuthGuard/JwtStrategy
    participant API as Feature endpoint

    Trusted->>Login: normalized email candidate + issuer secret
    Login->>Auth: validated email/header
    Auth->>Auth: length check + timingSafeEqual
    Auth->>JWT: sign sub/email with expiry
    JWT-->>Trusted: token
    Trusted-->>Dashboard: token
    Dashboard->>Guard: Authorization Bearer token
    Guard->>Guard: verify signature and expiration
    Guard->>API: request.user = email identity, verified=true
    API-->>Dashboard: protected response
```

No OTP/admin record/role/session participates. See [Authentication](./authentication.md).

## Product and Firebase flow

```mermaid
sequenceDiagram
    actor Admin
    participant ProductAPI
    participant Storage
    participant Firebase
    participant ProductService
    participant Mongo

    Admin->>Admin: choose productId
    Admin->>ProductAPI: POST /products/images
    ProductAPI->>Storage: validated files + productId
    Storage->>Firebase: create-only objects
    Firebase-->>ProductAPI: download URLs + paths
    ProductAPI-->>Admin: image metadata
    Admin->>ProductAPI: POST /products with URLs
    ProductAPI->>ProductService: CreateProductDto
    ProductService->>Mongo: insert Product
    Mongo-->>Admin: Product success envelope
```

## Manual Order sequence

```mermaid
sequenceDiagram
    actor Admin
    participant API as POST /orders/manual
    participant Service as OrdersService
    participant Mongo as orders

    Admin->>API: validated snapshot Order
    API->>Service: CreateManualOrderDto
    Service->>Service: canonicalize item snapshots
    Service->>Service: validate paise arithmetic and discount
    Service->>Service: derive/validate payment split
    Service->>Service: generate Order number, hashes, fingerprint
    Service->>Mongo: insertOne
    alt orderNumber collision
        Mongo-->>Service: code 11000
        Service->>Service: retry, max 10
    else success
        Service->>Mongo: find excluding private fields
        Mongo-->>API: Order
        API-->>Admin: 201 Order
    end
```

The API does not operationally use access/idempotency hashes. See [Workflows](./workflows.md).

## Order status sequence

```mermaid
sequenceDiagram
    actor Admin
    participant API as PATCH /orders/:orderNumber/status
    participant Mongo as orders

    Admin->>API: status and/or paymentStatus
    API->>API: require at least one enum value
    API->>Mongo: aggregation-pipeline findOneAndUpdate
    opt Order status changed and not last timeline status
        Mongo->>Mongo: append timeline entry
    end
    opt payment becomes paid and paidAt missing
        Mongo->>Mongo: set paidAt once
    end
    Mongo-->>Admin: updated Order without private fields
```

## Hamper flow

```mermaid
flowchart LR
    Search[GET /products filters/search] --> Select[Select Product ObjectIds]
    Select --> Create[POST /admin/hampers]
    Create --> Validate[Count every distinct Product ID]
    Validate --> Store[(Store live refs + quantity + customization)]
    Store --> Populate[Re-read and populate lightweight Products]
    Populate --> Map[Map stored products to response items]
    Map --> Frontend[Hamper detail response]
    Frontend --> Activate[PATCH status=active when needed]
```

## Customer/Wishlist flow

```mermaid
flowchart TD
    Request[GET /admin/customers] --> Customers[(Query Customers newest first)]
    Customers --> IDs[Collect Customer IDs]
    IDs --> Wishlists[(One Wishlist query)]
    Wishlists --> Populate[Populate projected Products]
    Populate --> Map[Map Products by Customer]
    Map --> Counts[orders.length + wishlist.length]
    Counts --> Response[Admin customer list]
```

## Database relationships

```mermaid
erDiagram
    CATEGORY ||--o{ PRODUCT : categorizes
    CATEGORY o|--o{ CATEGORY : hierarchy
    CUSTOMER ||--o| WISHLIST : owns
    WISHLIST }o--o{ PRODUCT : contains
    HAMPER }o--o{ PRODUCT : references
    CUSTOMER }o--o{ ORDER : stores_IDs_only
    DISCOUNT ||--o{ ORDER : copied_snapshot
```

Orders do not store Product/Customer/Discount ObjectId relationships in new manual writes; item and discount data are snapshots. The Customer-to-Order line represents the Customer schema's existing ObjectId array only.

## Discount status state

```mermaid
stateDiagram-v2
    [*] --> SCHEDULED: now < startAt
    [*] --> ACTIVE: startAt <= now <= endAt
    [*] --> EXPIRED: now > endAt
    SCHEDULED --> ACTIVE: time/read resolution
    ACTIVE --> EXPIRED: time/read resolution
    SCHEDULED --> STOPPED: stop
    ACTIVE --> STOPPED: stop
    EXPIRED --> STOPPED: stop
    STOPPED --> SCHEDULED: resume before start
    STOPPED --> ACTIVE: resume within interval
    STOPPED --> EXPIRED: resume after end
```

Date-derived changes normally occur in returned values; stop/resume explicitly persist status.
