# Authentication

## Implemented model

This server uses a two-step administration authentication boundary:

1. A trusted upstream server (described in Swagger as a Next.js auth function) calls `POST /auth/login` with a validated email and the shared `X-Auth-Issuer-Secret` header.
2. The dashboard uses the returned JWT as `Authorization: Bearer <token>` on guarded API routes.

The server itself does **not** authenticate a password, OTP, Firebase ID token, email ownership, admin allow-list, role, or Customer record. Any syntactically valid email can be placed in a JWT if the caller supplies the correct issuer secret.

## Sequence

```mermaid
sequenceDiagram
    actor Admin
    participant Upstream as Trusted auth function
    participant Login as POST /auth/login
    participant Auth as AuthService
    participant JWT as JwtService
    participant API as Guarded dashboard route
    participant Strategy as JwtStrategy

    Admin->>Upstream: Complete upstream authentication (outside this repository)
    Upstream->>Login: email + X-Auth-Issuer-Secret
    Login->>Login: ValidationPipe normalizes/validates email
    Login->>Auth: login(email, issuerSecret)
    Auth->>Auth: constant-time shared-secret comparison
    alt secret is valid
        Auth->>JWT: sign({ sub: normalizedEmail, email })
        JWT-->>Upstream: signed token with configured expiry
        Upstream-->>Admin: token
        Admin->>API: Authorization: Bearer token
        API->>Strategy: Passport JWT authentication
        Strategy->>Strategy: verify signature and exp
        Strategy-->>API: user = {_id: sub, email, isVerified: true}
        API-->>Admin: route response
    else missing/wrong secret
        Auth-->>Upstream: 403 Invalid auth issuer credentials.
    end
```

## Login request

`POST /auth/login` is intentionally not guarded by JWT. It has two inputs:

| Input | Rule |
| --- | --- |
| Header `X-Auth-Issuer-Secret` | Required in practice. Compared to `AUTH_ISSUER_SECRET`. Missing/wrong values produce 403. Joi requires the configured secret to be at least 32 characters at startup. |
| Body `email` | Required valid email. `LoginDto` trims and lowercases it before validation. Extra body fields are rejected globally. |

`AuthService.isValidIssuerSecret` converts both values to Buffers, first checks equal length, then calls Node's `timingSafeEqual`. The expected secret comes from `ConfigService.getOrThrow('auth.issuerSecret')`.

On success, the service signs:

```json
{
  "sub": "admin@example.com",
  "email": "admin@example.com"
}
```

`JwtService` adds standard issued/expiry claims. The signing secret is `JWT_SECRET`; token lifetime is `JWT_EXPIRES` (default `7d`). The response is:

```json
{ "token": "<signed JWT>" }
```

The token is returned only in JSON. This server does not set a cookie, persist a session, issue a refresh token, rotate tokens, or provide logout/revocation routes. `cookie-parser` is installed globally but is not part of the current authentication path.

## JWT validation

`JwtAuthGuard extends AuthGuard('jwt')`. Passport invokes `JwtStrategy` with:

| Setting | Value |
| --- | --- |
| Extractor | `ExtractJwt.fromAuthHeaderAsBearerToken()` |
| Signature secret | `jwt.secret` / `JWT_SECRET` |
| Expiration | Enforced (`ignoreExpiration: false`) |

After verification, `JwtStrategy.validate` returns:

```json
{
  "_id": "admin@example.com",
  "email": "admin@example.com",
  "isVerified": true
}
```

This object becomes `request.user`. `_id` is the JWT `sub` email string, not a MongoDB ObjectId. `isVerified` is always hard-coded to `true` for a validated token; there is no database lookup.

`GET /auth/me` simply returns this object and is useful for confirming the currently accepted bearer identity.

## Guard coverage

| Surface | Authentication |
| --- | --- |
| `GET /` | None |
| `POST /auth/login` | `X-Auth-Issuer-Secret`; no JWT |
| `GET /auth/me` | JWT |
| `/products/**` | Controller-level JWT guard |
| `/categories/**` | Controller-level JWT guard |
| `/orders/**` | Controller-level JWT guard |
| `/discounts/**` | Controller-level JWT guard |
| `/admin/customers/**` | Controller-level JWT guard |
| `/admin/hampers/**` | Controller-level JWT guard |
| `/api/docs` | No application guard |

The guard is declared on controllers rather than globally. There is no separate admin authorization guard: a valid token from this Auth flow can call every guarded route.

## Expiration and failures

- Token expiry is encoded by `JwtModule` using `JWT_EXPIRES` and enforced by Passport JWT.
- Missing, malformed, incorrectly signed, or expired bearer tokens return Nest/Passport 401 Unauthorized.
- Product and Hamper controllers catch that 401 with their feature filters and return their custom `UNAUTHORIZED` error envelopes.
- Other guarded controllers use Nest's default `{ statusCode: 401, message: "Unauthorized" }` style response.
- Wrong issuer credentials return 403, not 401.
- Invalid login email/unknown body fields return 400 before `AuthService.login` is called.

## Explicitly absent OTP lifecycle

There are no classes, routes, schemas, environment variables, or dependencies for:

- sending an OTP;
- hashing/storing an OTP;
- expiry or retry counters;
- OTP verification;
- email/SMS delivery;
- an OTP collection or cleanup TTL index.

Any OTP or user authentication that precedes the trusted `POST /auth/login` call exists outside this repository and cannot be inferred from this server.
