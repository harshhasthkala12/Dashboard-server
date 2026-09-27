# Error Handling

## Error boundaries

There is no global exception filter. Three response paths exist:

1. Product routes use `ProductExceptionFilter` (`@Catch()` at controller scope).
2. Hamper routes use `HamperExceptionFilter` (`@Catch()` at controller scope).
3. All other routes use Nest's default Express exception handling.

Services throw Nest exceptions for expected errors. Native SDK/database errors generally propagate unless a service explicitly translates them.

## Default Nest error shape

Auth, Categories, Orders, Discounts, Customers, and the root controller use the standard shape. A typical service exception is:

```json
{
  "message": "Category not found",
  "error": "Not Found",
  "statusCode": 404
}
```

A typical global DTO validation error is:

```json
{
  "message": [
    "property unexpected should not exist",
    "email must be an email"
  ],
  "error": "Bad Request",
  "statusCode": 400
}
```

Unhandled exceptions are converted by Nest to a 500 response. There is no custom logging/redaction filter in this repository for these modules.

## Product error envelope

```json
{
  "success": false,
  "timestamp": "2026-09-28T12:00:00.000Z",
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Validation failed"
  }
}
```

Status mapping:

| HTTP status | Product code |
| --- | --- |
| 401 | `UNAUTHORIZED` |
| 404 | `PRODUCT_NOT_FOUND` |
| 409 | `PRODUCT_CONFLICT` |
| Any other 4xx | `VALIDATION_ERROR` |
| 5xx / non-HttpException | `INTERNAL_SERVER_ERROR` |

For `HttpException`, the filter extracts a string response or `response.message`. Validation arrays are joined with `, `. Non-HTTP exceptions always expose only `Internal server error`.

Consequently an image-storage 404 is also coded `PRODUCT_NOT_FOUND`, and all Product 400 causes share `VALIDATION_ERROR`.

## Hamper error envelope

The shape is identical to Products, with these codes:

| HTTP status | Hamper code |
| --- | --- |
| 401 | `UNAUTHORIZED` |
| 404 | `HAMPER_NOT_FOUND` |
| 409 | `HAMPER_CONFLICT` |
| Any other 4xx | `VALIDATION_ERROR` |
| 5xx / non-HttpException | `INTERNAL_SERVER_ERROR` |

The same message extraction/joining and 500 hiding logic applies.

## Expected errors by status

### 400 Bad Request

Sources include:

- global DTO violations, unknown fields, invalid transformed query values;
- invalid Product/Category/Hamper/Customer ObjectIds;
- inverted Product/Order price ranges;
- conflicting/invalid Order date filters;
- missing/invalid image files, unsafe filenames, invalid delete paths;
- Mongoose validation/cast errors translated by Product/Category/Hamper services;
- missing Hamper Products;
- manual Order snapshot, arithmetic, discount, payment, or paid-date inconsistencies;
- empty Order status updates;
- invalid/empty Discount edits and invalid Discount periods/values.

### 401 Unauthorized

Passport JWT returns 401 for missing, malformed, invalid-signature, or expired bearer tokens. Product/Hamper filters convert the body to their envelope; other controllers retain default Nest output.

### 403 Forbidden

`POST /auth/login` returns `ForbiddenException('Invalid auth issuer credentials.')` for missing/wrong `X-Auth-Issuer-Secret`. Login email validation failures are 400 instead.

### 404 Not Found

- Product/Category/Hamper/Customer record not found after valid ObjectId.
- Order missing for exact Order number on detail/status/delete.
- Discount missing for exact Discount ID on detail/edit/stop/resume/delete.
- Firebase Product object missing on explicit delete.

Bulk Order delete by customer returns 200 with zero count instead of 404. Valid Customer without Wishlist returns 200 with an empty array.

### 409 Conflict

- Product duplicate-key writes become `Product slug or variant SKU already exists`, even when the collision is `productId`.
- Category duplicate-key writes become `Category slug already exists`.
- Hamper duplicate-key writes become `Hamper slug or hamperId already exists`.
- Firebase create-only upload detects 409/412 for the same folder/filename and returns a Product/Category-specific Conflict message.

Discount/Order generated-ID duplicate collisions are retried rather than immediately returned as 409.

### 503 Service Unavailable

- Manual Order creation fails after ten Order-number collision attempts: `Unable to allocate a unique order; retry`.
- Discount creation fails if sequence is unsafe or after ten ID collisions.
- Discount update fails after ten concurrent validation-field changes.

### 500 Internal Server Error

Examples include unhandled MongoDB/Firebase connectivity/permission errors and native collection errors not explicitly translated. Product/Hamper custom filters hide exception details in their body. Default Nest handling is used elsewhere.

## Service translation behavior

| Service | Translation |
| --- | --- |
| Products | Duplicate code 11000 → 409; all other create/update errors → 400 with original Error message or `Invalid product data` |
| Categories | Duplicate code 11000 → 409; other create/update errors → 400 with message or `Invalid category data` |
| Hampers | Duplicate code 11000 → 409; other create/update errors → 400 with message or `Invalid hamper data` |
| Orders | Retries only duplicate errors attributable to `orderNumber`; other insert errors propagate |
| Discounts | Creation retries any code 11000; update uses optimistic retry; unrelated errors propagate |
| Storage | 409/412 upload → Conflict; delete 404 → NotFound; other errors propagate |

Because Product/Category/Hamper generic write handlers reuse the underlying Error message, Mongoose schema messages may appear in 400 responses. Product/Hamper filters join arrays but do not otherwise normalize message wording.

## Partial-operation behavior

There are no MongoDB transactions or Firebase compensating transactions:

- Multi-file upload can partially succeed.
- Category upload can leave an object if Mongo update fails.
- Category relationship synchronization can partially complete.
- Product/Hamper/Category deletion does not cascade.

These are current error/consistency semantics, not proposed behavior.
