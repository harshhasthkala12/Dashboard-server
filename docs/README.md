# Dashboard Server Documentation

This folder is the implementation reference for the NestJS dashboard server in this repository. It was generated from the source tree as it exists on 28 September 2026. Source code remains authoritative if it changes after that date.

The server is an authenticated administration API. It manages products, categories, discounts, manual orders, hampers, and read-only customer/wishlist views. It stores application data in MongoDB and product/category image objects in Firebase Storage.

## Important scope boundaries

Several flows named in older project language are **not implemented in this server**:

- There is no OTP generation, OTP verification, OTP collection, or email/SMS provider.
- There is no admin email allow-list or role model. Possession of `AUTH_ISSUER_SECRET` is what permits JWT issuance for any valid email.
- There are no public or customer-authenticated checkout endpoints. `POST /orders/manual` is an admin-only manual order operation.
- Order records contain `accessTokenHash`, `idempotencyKeyHash`, and `requestFingerprint`, but this API does not accept an idempotency key, return an access token, or use those hashes to deduplicate/retrieve orders.
- Wishlist routes are read-only dashboard views. This server does not add or remove wishlist items.
- Hampers reuse Product ObjectIds. There is no separate hamper product-search, activation, or image-upload route; administrators use `GET /products`, `PATCH /admin/hampers/:id`, and URL fields respectively.
- There is no featured-products route. Featured products are obtained through `GET /products?isFeatured=true`.

These are statements about the current implementation, not proposed changes.

## Documentation map

| Document | Contents |
| --- | --- |
| [Architecture](./architecture.md) | Bootstrap, layers, dependency injection, module graph, request lifecycle, integrations, and response/error boundaries |
| [Codebase](./codebase.md) | Actual repository tree and file/module responsibilities |
| [Authentication](./authentication.md) | Issuer-secret login, JWT generation/validation, guard behavior, expiry, and security boundary |
| [API reference](./api-reference.md) | Every implemented route, authentication, headers, parameters, body DTO, response, and errors |
| [Database schema](./database-schema.md) | All MongoDB collections, embedded structures, defaults, validation, and relationships |
| [Workflows](./workflows.md) | Product, upload, order, hamper, category, customer, and wishlist data flows |
| [Firebase](./firebase.md) | Firebase Admin initialization, paths, uploads, conflicts, deletion, and cleanup behavior |
| [Environment](./environment.md) | Every environment variable actually read, runtime configuration, CORS, scripts, and deployment assumptions |
| [Indexes](./indexes.md) | Every declared/runtime-created MongoDB index and the query or constraint it supports |
| [Validation](./validation.md) | Global pipe, DTO validation/transforms/defaults, service checks, and schema checks |
| [Error handling](./error-handling.md) | Default Nest errors, feature exception envelopes, status mapping, and concrete errors |
| [Diagrams](./diagrams.md) | Consolidated Mermaid architecture, module, request, authentication, workflow, and data diagrams |

Existing historical/special-purpose material remains under [`docs/modules`](./modules/). `ORDER_MIGRATION_V2.md` documents the one-off order migration. `PRODUCT_MODULE.md` covers a broader multi-repository storefront scope and should not be mistaken for this dashboard server's API reference.

## Quick facts

| Concern | Implementation |
| --- | --- |
| Framework | NestJS 11 on Express |
| Language/build | TypeScript, `module: nodenext`, target ES2023, output in `dist/` |
| Database | MongoDB through Mongoose; typed Mongoose models for Products, Categories, Customers, Wishlists, and Hampers; native collection access for Orders and Discounts |
| Authentication | Server-to-server issuer secret exchanges an email for an HMAC JWT; guarded routes use Passport JWT bearer authentication |
| Object storage | Firebase Admin Storage for product and category images |
| API documentation | Swagger UI at `/api/docs` |
| API prefix | None |
| Default listen address | `0.0.0.0:5000` |
| CORS origins | `http://localhost:3001`, `https://harshhasthkala-dashboard.vercel.app`, and requests without an Origin header |
| Global request validation | Transform, whitelist, and reject non-whitelisted fields |

## Route inventory

The application exposes 40 route handlers: one root health-like response, two Auth handlers, eight Product handlers, eight Category handlers, seven Order handlers, seven Discount handlers, two Customer handlers, and five Hamper handlers. All feature routes except `POST /auth/login` are JWT guarded; `/` and Swagger are not guarded by application code.

## Local verification

From the server root:

```powershell
npm run build
npm test -- --runInBand
npm run test:e2e
```

The default e2e bootstrap imports `AppModule`, so its environment and external MongoDB/Firebase requirements apply unless tests override providers.
