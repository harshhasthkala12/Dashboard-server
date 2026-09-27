# Firebase Storage Integration

## Initialization

`FirebaseModule` provides `FirebaseService` and `StorageService`, exporting only `StorageService`. Product and Category modules import it.

When `FirebaseService` is constructed:

1. It checks `firebase-admin/app.getApps()[0]` and reuses that app if present.
2. Otherwise it calls `initializeApp` with a service-account certificate composed from `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY`.
3. Literal `\n` sequences in the private key are replaced with actual newline characters.
4. It gets the named bucket using `getStorage(app).bucket(FIREBASE_STORAGE_BUCKET)`.

The bucket environment value must be the bucket name, not a `gs://` URI. Startup Joi validation explicitly rejects values beginning with `gs://`.

No Firebase Authentication, Firestore, Realtime Database, Cloud Messaging, or client SDK is used by this server.

## Object layout

```text
<configured bucket>/
├── product_images/
│   └── <10-character productId>/
│       └── <original filename>
└── category_images/
    └── <Category Mongo ObjectId>/
        └── <original filename>
```

There is no `custom_images`, Order, Hamper, Customer, or temporary folder in this codebase.

## Common upload mechanics

`StorageService` validates that `path.basename(originalname)` exactly equals the original string and rejects empty, `.`, `..`, or directory-containing names. Controller Multer filters already enforce allowed image extension/MIME pairs.

Objects are saved with:

```text
resumable: false
precondition: ifGenerationMatch = 0
contentType: uploaded MIME
metadata.firebaseStorageDownloadTokens: random UUID
```

The precondition makes each path create-only. Firebase/Google Storage errors with code 409 or 412 become Nest 409 Conflict with a feature-specific message. Other errors propagate.

After saving, `getDownloadURL(storedFile)` returns the public tokenized download URL. Upload methods return `{ url, path }` internally.

## Product image upload

Route: `POST /products/images`.

- JWT guarded.
- Multipart field name `images`; maximum 20 files.
- Each file maximum 10 MiB.
- Allowed extension/MIME combinations: `.jpg`/`.jpeg` with `image/jpeg`, `.png` with `image/png`, `.gif` with `image/gif`, `.webp` with `image/webp`.
- `productId` is validated as exactly 10 alphanumeric characters.
- Product existence is not checked; pre-creation upload is supported.
- Controller calls all uploads concurrently and returns a Product success envelope.

Objects use `product_images/{productId}/{originalFilename}`. Two different Product IDs may use the same filename; the same path cannot be overwritten.

The returned path is not automatically persisted in Product image metadata, whose schema contains only URL, alt text, and position. Clients must retain/reconstruct paths for explicit deletion.

## Product image deletion

Route: `DELETE /products/images` with JSON `{ path }`.

The path must:

- begin with `product_images/`;
- contain a 10-character alphanumeric Product ID;
- contain a non-empty trailing object name;
- contain no `..`;
- not end in `/`.

The exact object is deleted. Firebase error code 404 becomes `NotFoundException('Image not found')`. Success returns `{ message: 'Image deleted successfully', path }`, wrapped by the Product response helper.

No check confirms that the path belongs to an existing Product or appears in a Product image array. No MongoDB update occurs.

## Category image upload

Route: `POST /categories/image/:id`.

- JWT guarded.
- Multipart field name `image`; one file, maximum 10 MiB, same type list as Products.
- Category ObjectId is validated and existence is checked before upload.
- Object path is `category_images/{categoryId}/{originalFilename}`.
- After upload, the Category is updated to `{ image: { url: uploaded.url } }` with Mongoose validators.
- Response includes only the message and Category image object; the object path is not returned by the controller/service result.

## Cleanup and failure behavior

Implemented cleanup is limited to the explicit Product image deletion endpoint.

- Product deletion does not delete its folder/objects.
- Product update does not compare old/new URLs or delete objects.
- A failed Product document creation after successful pre-uploads leaves those objects.
- Concurrent multi-file Product upload has no compensation; earlier successful files remain if a later promise rejects.
- Category image replacement does not delete the previous object.
- Category deletion does not delete Category image objects.
- If Category upload succeeds but MongoDB update fails, the new object remains.
- There is no Category image delete endpoint.
- Hampers accept image URLs but have no storage endpoint.
- No lifecycle job, orphan scanner, signed URL expiry, or folder-level delete is implemented.

## Responses and errors

| Condition | Result |
| --- | --- |
| Invalid extension/MIME | 400 from Multer file filter |
| File over 10 MiB | 400-class Multer exception |
| Missing file(s) | Explicit 400 from controller |
| Unsafe filename | 400 `Invalid image filename` |
| Existing object path | 409 with Product/Category-specific filename message |
| Product delete path invalid | 400 `Invalid product image path` (normally DTO catches first) |
| Product object missing on delete | 404 `Image not found` |
| Other SDK/network/permission error | Propagates; Product filter hides unknown details as 500, Category uses Nest default handling |

See [Environment](./environment.md) for credentials and [Workflows](./workflows.md) for the two-phase Product flow.
