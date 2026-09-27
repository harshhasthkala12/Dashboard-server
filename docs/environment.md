# Environment, Runtime, and Deployment

## Environment variables

Only the variables below are read by application or migration code. Values from the real `.env` are intentionally not documented.

| Variable | Required | Default / constraint | Consumer and purpose |
| --- | --- | --- | --- |
| `PORT` | No | Joi numeric default 5000; bootstrap also falls back to 5000 after `Number(...)` | HTTP listen port and `configuration.port` (the latter is not used by `main.ts`) |
| `MONGODB_URI` | Yes | Non-empty string | Root Mongoose connection; read directly by Order migration script |
| `JWT_SECRET` | Yes | String | HMAC secret used by `JwtModule` and `JwtStrategy` |
| `JWT_EXPIRES` | No | `7d` | JWT `signOptions.expiresIn` |
| `AUTH_ISSUER_SECRET` | Yes | String, minimum 32 characters | Shared server-to-server secret accepted by `POST /auth/login` |
| `FIREBASE_PROJECT_ID` | Yes | String | Firebase service-account project ID |
| `FIREBASE_CLIENT_EMAIL` | Yes | String | Firebase service-account client email |
| `FIREBASE_PRIVATE_KEY` | Yes | String | Firebase service-account private key; escaped newlines are converted |
| `FIREBASE_STORAGE_BUCKET` | Yes | String not starting `gs://` | Existing bucket name used by Firebase Admin Storage |

No Order access secret, admin email list, SMTP/email, OTP, payment, frontend URL, log level, cookie secret, or CORS environment variable is read.

## Configuration mapping

`configuration.ts` exposes:

```text
port
database.uri
jwt.secret
jwt.expiresIn
auth.issuerSecret
firebase.projectId
firebase.clientEmail
firebase.privateKey
firebase.storageBucket
```

`ConfigModule.forRoot` is global, loads this mapping, validates with `envValidationSchema`, and uses Nest Config's default dotenv behavior. Feature modules can inject `ConfigService` without importing `ConfigModule` again.

Startup fails before listening if a required value is missing/invalid. Runtime code uses `getOrThrow` for issuer secret and all Firebase/JWT verification settings, except JwtModule's signing `secret` uses `get<string>` after startup validation.

## HTTP and CORS configuration

The server listens on `0.0.0.0`, making it reachable through any container/VM network interface allowed by the deployment platform.

Hard-coded accepted origins:

```text
http://localhost:3001
https://harshhasthkala-dashboard.vercel.app
```

Requests with no `Origin` header are also accepted. Other browser origins cause the CORS callback to return `Error('Not allowed by CORS')`. `credentials: true` is enabled. Methods and headers use the CORS library defaults; there is no environment-driven origin expansion.

There is no global `/api` prefix. `/api/docs` is only the Swagger UI path.

## Swagger

`main.ts` creates an OpenAPI document with:

- title `Ecommerce Admin API`;
- description `Internal Ecommerce Admin Dashboard API`;
- version `1.0`;
- bearer auth scheme;
- controller/DTO decorators from the codebase.

Swagger UI is served at `/api/docs` without a JWT guard. Swagger metadata does not change actual runtime validation or authorization.

## Package scripts

| Command | Actual action |
| --- | --- |
| `npm run build` | `nest build` into `dist/`; Nest CLI deletes old output first |
| `npm start` | `node dist/main.js` |
| `npm run start:prod` | `node dist/main.js` (same as `start`) |
| `npm run dev` | `nest start --watch` |
| `npm run start:debug` | Nest watch mode with debugger |
| `npm run lint` | ESLint with `--fix` over source/apps/libs/test patterns |
| `npm run format` | Prettier write over `src/**/*.ts` and `test/**/*.ts` |
| `npm test` | Jest unit tests using package config |
| `npm run test:e2e` | Jest with `test/jest-e2e.json` |
| `npm run test:cov` | Jest coverage |

`package.json` contains no engines field and no deployment platform definition.

## Build output and TypeScript

- Source root: `src`.
- Output: `dist`.
- Module/module resolution: NodeNext.
- Target: ES2023.
- Decorator metadata and experimental decorators enabled for Nest.
- Declarations and source maps emitted.
- Build excludes tests, `dist`, and `node_modules`.

## Database deployment requirements

The MongoDB principal must be able to:

- connect to the database named/resolved by the URI;
- read/write all seven collections;
- list indexes on `orders`;
- create indexes on `orders` and `discounts` during startup;
- allow Mongoose-declared schema index creation according to runtime settings.

Application startup awaits Order/Discount index initialization. Connectivity/permission errors there prevent successful module initialization.

The repository uses no explicit connection pool/timeouts/read preference/write concern/replica-set options beyond the URI. It also has no transaction use, Mongo health endpoint, or automatic migration framework.

## Firebase deployment requirements

- Service-account certificate values must belong to a project authorized for the named bucket.
- The bucket must already exist; this server does not create/configure it or deploy Storage rules.
- The runtime must have outbound network access to Firebase/Google Storage.
- Private keys commonly stored with escaped newlines are supported.

Because Product and Category modules import FirebaseModule, Firebase provider construction occurs as part of normal application creation, not only on the first upload request.

## Order migration deployment

The migration is a manual operational tool, not a package script:

```powershell
npx ts-node scripts/migrate-orders-v2.ts
npx ts-node scripts/migrate-orders-v2.ts --apply
```

It reads `MONGODB_URI` from the process environment directly. Dry-run is the default. The existing migration document requires a database snapshot, duplicate Order-number resolution, and review of unresolved records before applying. A full data rollback requires restoring that snapshot because item rewrites remove legacy fields.

## Assumptions and absent infrastructure

Present assumptions:

- An upstream auth function safely owns `AUTH_ISSUER_SECRET` and performs any real administrator identity verification outside this repository.
- The dashboard retains the returned JWT and sends a bearer header.
- MongoDB already contains Customers/Wishlists potentially written by another service.
- Firebase URLs stored in MongoDB remain usable by consuming applications.
- The process clock/time zone database supports `Asia/Kolkata` for Order numbers. Other Order date filters use UTC.

Not defined here:

- Dockerfile/Compose/Kubernetes/manifests;
- Vercel/Render/Railway/PM2/systemd configuration;
- TLS or reverse proxy;
- structured logging/monitoring/tracing;
- rate limiting, Helmet, compression, CSRF protection;
- readiness/liveness endpoints;
- graceful shutdown hooks;
- secrets manager integration;
- CI/CD workflow;
- backups beyond the migration document's manual instruction.

These items are not asserted to be absent from the wider production environment—only from this repository.
