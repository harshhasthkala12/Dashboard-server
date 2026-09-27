# Product Module

> **Authoritative implementation documentation**  
> **Audited:** 15 September 2026  
> **Primary scope:** <code>../../website/client</code> (Next.js storefront) and <code>../../website/server</code> (NestJS public API)  
> **Related producer:** <code>../client</code> and the current Dashboard Server write the product records consumed by the storefront.

This document describes the code that exists. Features that are absent, partially wired, or contract-incompatible are identified explicitly; they are not presented as implemented behavior.

## 1. Overview

The Product module is the storefront's product-discovery and purchase-entry system. It lets a visitor:

- browse the complete active catalog and category collections;
- search from the global header or a dedicated results page;
- combine rating, availability, category, price, and sort controls;
- open a product by slug;
- inspect ordered imagery, descriptions, ratings, tags, and attributes;
- select an active variant and enter product-enabled customization;
- add a compact snapshot to a Redux cart persisted in <code>localStorage</code>;
- carry product, variant, quantity, and customization data into checkout.

The business purpose is to convert the product data maintained by Harsh Hasthkala administrators into a public, mobile-first shopping experience while keeping catalog filtering, visibility, and authoritative order pricing on the NestJS side.

### Application boundaries

| Boundary | Responsibility |
| --- | --- |
| Dashboard Client and Dashboard Server | Create and maintain products, variants, flags, SEO fields, and Firebase-backed product image URLs. |
| Website Server (NestJS) | Reads MongoDB, exposes active products only, validates public queries, removes private fields, orders images, and revalidates products during order creation. |
| Website Client (Next.js) | Server-renders catalog/detail routes, owns interactive variant/customization UI, and calls the Website Server through the centralized Axios client. |
| Browser state | TanStack Query caches client-side product queries; Redux owns the cart and modal state; <code>localStorage</code> persists cart snapshots and customization drafts. |
| Firebase Storage | Product URLs are read from product data. Shopper customization images are uploaded directly from the browser during checkout. |

~~~mermaid
flowchart LR
    Admin[Admin] --> DC[Dashboard Client]
    DC --> DS[Dashboard NestJS API]
    DS --> DB[(MongoDB products)]
    Browser[Shopper browser] --> Next[Next.js Website Client]
    Next --> WS[Website NestJS API]
    WS --> DB
    Next --> RQ[TanStack Query]
    Next --> Redux[Redux cart and UI]
    Redux <--> LS[(localStorage)]
    Next -->|customization upload at checkout| FS[Firebase Storage]
    Next -->|POST orders| WS
~~~

All public Product controllers are decorated with <code>@Public()</code>. A request without an Authorization header is allowed. If a browser does send a bearer token, the global Firebase guard validates it before serving the otherwise-public route.

## 2. Folder Structure

Product behavior is organized by rendering concern rather than under a single feature directory.

~~~text
website/client/
├── next.config.ts
├── public/images/utils/
│   ├── no-image.jpg
│   └── empty-cart.png
└── src/
    ├── app/
    │   ├── layout.tsx
    │   ├── page.tsx
    │   ├── cart/page.tsx
    │   ├── products/
    │   │   ├── page.tsx
    │   │   ├── loading.tsx
    │   │   ├── error.tsx
    │   │   └── [slug]/
    │   │       ├── page.tsx
    │   │       ├── product-data.ts
    │   │       ├── loading.tsx
    │   │       ├── error.tsx
    │   │       └── not-found.tsx
    │   ├── search/{page,loading,error}.tsx
    │   └── categories/[slug]/{page,loading,error,not-found}.tsx
    ├── components/
    │   ├── layouts/Search/Search.tsx
    │   ├── home/
    │   │   ├── FeaturedProducts/FeaturedProducts.tsx
    │   │   ├── NewArrivals/NewArrivals.tsx
    │   │   └── ProductShelf/
    │   │       ├── ProductCard.tsx
    │   │       ├── ProductCardCartButton.tsx
    │   │       ├── ProductShelf.tsx
    │   │       └── ProductSkeleton.tsx
    │   └── product/
    │       ├── Availability/Availability.tsx
    │       ├── Customization/{Customization,CustomizationImage,CustomizationInputs}.tsx
    │       ├── DeliveryInfo/DeliveryInfo.tsx
    │       ├── Description/Description.tsx
    │       ├── Price/Price.tsx
    │       ├── ProductGallery/{ProductGallery,ProductHero}.tsx
    │       ├── ProductInfo/ProductInfo.tsx
    │       ├── ProductListing/{CatalogPagination,ProductFilters,ProductGrid,SortSelect,index}.tsx
    │       ├── RelatedProducts/RelatedProducts.tsx
    │       ├── ShareButton/ShareButton.tsx
    │       ├── StickyMobileCTA/StickyMobileCTA.tsx
    │       ├── TrustBadges/TrustBadges.tsx
    │       ├── VariantSelector/VariantSelector.tsx
    │       └── index.ts
    ├── features/
    │   ├── products/{product-customization.storage,index}.ts
    │   ├── cart/
    │   │   ├── components/{CartDrawer,CartLineItem,CartPage,CartSummary}.tsx
    │   │   └── store/{cart-hooks,cart-item,cart-selectors,cart-slice,cart-storage,index}.ts
    │   └── checkout/
    │       ├── checkout-customization.ts
    │       └── components/CheckoutModal.tsx
    ├── hooks/
    │   ├── product/{useProducts,useProduct,useFeaturedProducts,useNewArrivals,useRelatedProducts,index}.ts
    │   ├── redux.ts
    │   └── useAppInitialization.ts
    ├── lib/
    │   ├── catalog-query.ts
    │   ├── queryKeys.ts
    │   └── firebase/storage.ts
    ├── providers/{app-providers,QueryProvider}.tsx
    ├── services/
    │   ├── api/{api,endpoints,errors,http-client,types,index}.ts
    │   ├── category/category.service.ts
    │   ├── order/order.service.ts
    │   └── product/{product.service,index}.ts
    ├── store/{store,provider,index}.ts(x)
    └── types/{api,cart,order,pagination,product,index}.ts

website/server/src/
├── app.module.ts
├── main.ts
├── common/
│   ├── decorators/public.decorator.ts
│   ├── exceptions/application.exception.ts
│   ├── filters/all-exceptions.filter.ts
│   ├── interceptors/response.interceptor.ts
│   └── pipes/{global-validation,identifier-validation}.pipe.ts
└── modules/
    ├── product/
    │   ├── constants/product-cache.constant.ts
    │   ├── dto/{product-param,product-query,product-response}.dto.ts
    │   ├── enums/product-sort.enum.ts
    │   ├── filters/product-exception.filter.ts
    │   ├── interfaces/{product,product-query}.interface.ts
    │   ├── schemas/{product.schema,product.schema.spec}.ts
    │   ├── validation/product.validation.ts
    │   ├── product.controller.ts
    │   ├── product.module.ts
    │   ├── product.repository.ts
    │   └── product.service.ts
    ├── category/
    │   ├── category.controller.ts
    │   ├── category.repository.ts
    │   ├── category.service.ts
    │   └── dto/category-product-query.dto.ts
    └── orders/
        ├── dto/create-order.dto.ts
        └── services/order.service.ts
~~~

### File responsibilities

| File or group | Purpose, responsibilities, and use |
| --- | --- |
| <code>app/products/page.tsx</code> | Server Component for the full catalog. Parses the query locally, fetches products/categories concurrently, renders count, filters, sort, cards, pagination, and empty state. |
| <code>app/products/loading.tsx</code> | Route skeleton with header, filter rail, and 12 card placeholders. |
| <code>app/products/error.tsx</code> | Client error boundary for catalog failures. It logs the error and offers retry/home actions; its retry prop is currently incompatible with this installed Next.js version (see Known Limitations). |
| <code>app/products/[slug]/page.tsx</code> | Product-detail Server Component and dynamic metadata producer. Converts <code>PRODUCT_NOT_FOUND</code> into <code>notFound()</code>. |
| <code>app/products/[slug]/product-data.ts</code> | React <code>cache</code> wrapper that shares the Axios detail request between metadata generation and page rendering for one server render. |
| Detail <code>loading.tsx</code>, <code>error.tsx</code>, <code>not-found.tsx</code> | Product-specific skeleton, recoverable failure state using Next 16's <code>unstable_retry</code>, and branded missing-product state. |
| <code>app/search/page.tsx</code> and states | Server-rendered full search results. Maps public URL key <code>q</code> to API key <code>search</code>; fetches only for a nonempty query. |
| <code>app/categories/[slug]/page.tsx</code> and states | Category metadata, child-category navigation, and descendant-aware product results. Reuses Product filters/grid/sort/pagination. |
| <code>app/page.tsx</code> | Home route that composes Featured and New Arrival product shelves. |
| <code>app/cart/page.tsx</code> | Static metadata plus the client-side persisted cart view. |
| <code>components/layouts/Search/Search.tsx</code> | Global 300 ms debounced combobox, five-result suggestions, keyboard navigation, and navigation to detail/full results. |
| <code>components/home/ProductShelf/*</code> | Shared card, skeletons, and React Query-driven featured/new shelf. <code>ProductCardCartButton.tsx</code> is implemented but currently has no importer. |
| <code>components/product/ProductListing/*</code> | URL-based filters, sort selector, responsive grid, and link-based pagination. |
| <code>components/product/ProductGallery/*</code> | Client interaction island. <code>ProductHero</code> coordinates variant/customization state; <code>ProductGallery</code> renders ordered images, thumbnails, and swipe selection. |
| <code>components/product/ProductInfo/*</code> | Purchase-side detail UI: price, availability, rating, variant selection, customization, cart action, wishlist, share, tags, and mobile CTA. |
| Remaining <code>components/product/*</code> | Focused presentational sections for description, attributes/capabilities, delivery, trust badges, related products, pricing, availability, and sharing. |
| <code>features/products/product-customization.storage.ts</code> | Per-product draft schema, migration, Spotify validation, <code>localStorage</code> read/write/clear, and a same-tab cleared event. |
| <code>features/cart/store/*</code> | Product-to-cart transformation, identity/quantity reducers, validated versioned persistence, derived totals, and typed hooks. |
| <code>features/cart/components/*</code> | Cart drawer/page, line rendering, quantity controls, customization previews, and checkout entry. |
| <code>features/checkout/checkout-customization.ts</code> | Normalizes cart customization, uploads data-URL images to Firebase, updates persisted URLs, and emits compact order items. |
| <code>features/checkout/components/CheckoutModal.tsx</code> | Validates checkout form, prepares product items, supplies idempotency/access headers through the order service, and clears the cart after success. |
| <code>hooks/product/*</code> | TanStack Query wrappers around all Product service methods with stable keys and AbortSignal forwarding. |
| <code>lib/catalog-query.ts</code> | Shared validated catalog parser used by category pages. The main Products page currently duplicates it. |
| <code>lib/queryKeys.ts</code> | Hierarchical product/category/application cache-key factory. |
| <code>providers/QueryProvider.tsx</code> | Query cache policy: 60 s stale, 5 min garbage collection, two retries, reconnect refetch, no focus refetch. |
| <code>store/provider.tsx</code> | Hydrates the cart once, persists later Redux changes, and clears orphaned Product customization drafts. |
| <code>services/api/*</code> | Axios instance, backend URL/timeout, optional Firebase bearer attachment, endpoint registry, and normalized <code>ApiError</code>. |
| <code>services/product/product.service.ts</code> | Typed public Product API boundary. It does no runtime decoding or Product transformation. |
| <code>services/category/category.service.ts</code> | Normalizes category identifiers and exposes category-scoped Product retrieval. Product objects pass through unchanged. |
| <code>types/product.ts</code> | Canonical frontend Product/nested interfaces and nonmutating image sort helper. |
| <code>types/cart.ts</code>, <code>types/pagination.ts</code>, <code>types/order.ts</code> | Compact cart snapshots, Product list pagination, and checkout request contracts. |
| <code>server/modules/product/product.controller.ts</code> | Public route definitions, Swagger descriptions, Product exception filter, and cache headers. |
| <code>server/modules/product/product.service.ts</code> | Builds pagination results, lowercases lookup slugs, delegates persistence queries, and throws canonical not-found errors. |
| <code>server/modules/product/product.repository.ts</code> | Mongo filters, projections, sort rules, pagination, curated and related queries, and output image ordering. |
| Product DTOs/validation/schema/interfaces | Validate queries and slugs, describe Swagger output, define persistence/defaults/indexes, and define server-side types. |
| <code>server/modules/category/*</code> | Resolves an active category and its active descendants before delegating the filtered list to <code>ProductService</code>. |
| <code>server/modules/orders/*</code> | Checkout trust boundary: reloads products, checks status/availability/customization/variant, recalculates price, and writes immutable order snapshots. |
| <code>next.config.ts</code> | Allows optimized Product images from every HTTP and HTTPS hostname. This is functional but overly broad. |

## 3. Routing

| Route | Parameters | Rendering/data strategy | Navigation |
| --- | --- | --- | --- |
| <code>/</code> | None | Server page containing client Product shelves backed by TanStack Query. | Cards link to slug pages; section links target catalog URLs. |
| <code>/products</code> | <code>page</code>, <code>search</code>, <code>category</code>, <code>rating</code>, <code>available</code>, <code>minPrice</code>, <code>maxPrice</code>, <code>sort</code> | Async Server Component. Awaits Next 16's promised <code>searchParams</code>, calls Product and Category services in parallel, then renders HTML. | Filter/sort/page controls push a new URL without scrolling. Cards use <code>/products/{slug}</code>. |
| <code>/products/[slug]</code> | Lowercase URL-safe Product slug | Async Server Component. Metadata and UI share <code>getProduct(slug)</code> through React request memoization. The interactive hero hydrates as a client island. | Product cards, search suggestions, and cart lines navigate here. |
| <code>/search</code> | <code>q</code>, <code>page</code> | Async Server Component. Blank <code>q</code> avoids an API call; nonblank <code>q</code> requests 24 results. | Header submit uses <code>/search?q=...</code>; pagination preserves <code>q</code>. |
| <code>/categories/[slug]</code> | Category slug plus catalog query values except effective category | Async Server Component. Loads category, children, and descendant-aware products. | Category pages and cards link here; Product cards still link to Product slugs. |
| <code>/cart</code> | None | Server shell with client Cart page. Items appear after Redux hydration from storage. | Product/cart links return to Product slugs; Checkout opens a modal, not another route. |

There is no Next.js Product route handler and no <code>/api/products</code> proxy. There is also no <code>/products/[id]</code> route: storefront detail identity is the slug; Mongo <code>_id</code> is used only for related lookup and backend/order identity.

### Rendering and route-state behavior

- Catalog, category, search, detail, and related requests originate in Server Components except the header suggestions and home shelves.
- Product list pages do not hydrate fetched products into Redux or TanStack Query.
- <code>loading.tsx</code> provides navigation skeletons; <code>error.tsx</code> catches segment failures; detail/category routes add <code>not-found.tsx</code>.
- No <code>generateStaticParams</code>, <code>revalidate</code>, <code>use cache</code>, or explicit dynamic/static directive exists.
- Axios is used instead of Next's extended <code>fetch</code>; therefore the Product service does not participate in Next's data cache automatically.

### Metadata and slug behavior

- Root metadata defines <code>%s | Harsh Hasthkala</code> as the title template.
- <code>/products</code> declares a static title and description. Its title already contains the brand suffix, so the root template can produce a duplicated suffix.
- <code>/search</code> has static metadata; the query is not included in its metadata.
- Product detail dynamically uses <code>seo.title || name</code>, <code>seo.description || shortDescription</code>, SEO keywords or tags, optional canonical URL, and the lowest-position Open Graph image.
- The backend validates slugs against lowercase alphanumeric words separated by single hyphens. It lowercases again in the service after validation.

## 4. Product Data Model

The Website Client consumes the public Product response directly; there is no Product normalizer or runtime schema parser.

~~~ts
export interface Product {
  _id: string;
  productId?: string;
  name: string;
  slug: string;
  shortDescription?: string;
  longDescription?: string;
  category: string;
  images: ProductImage[];
  variants: ProductVariant[];
  attributes: ProductAttribute[];
  customization: ProductCustomization;
  pricing: number;
  seo: ProductSeo;
  tags: string[];
  ratings: ProductRating;
  reviewCount: number;
  isAvailable: boolean;
  isFeatured: boolean;
  createdAt: string;
  updatedAt: string;
}
~~~

| Field | Frontend type | Meaning and consumers |
| --- | --- | --- |
| <code>_id</code> | <code>string</code> | Mongo identifier. Required by detail validity, React keys, related lookup, and the Website order backend. |
| <code>productId</code> | <code>string?</code> | Ten-character cross-system ID generated by the persistence schema. The client prefers it for cart/draft identity, although the server schema makes it required. |
| <code>name</code> | <code>string</code> | Heading, card/cart label, accessible fallback, sharing title, and SEO fallback. |
| <code>slug</code> | <code>string</code> | Detail URL and cart return link. |
| <code>shortDescription</code> | <code>string?</code> | Detail summary, share text, and metadata-description fallback. |
| <code>longDescription</code> | <code>string?</code> | Optional story section, rendered as escaped text with preserved line breaks. |
| <code>category</code> | <code>string</code> | Public API currently serializes the category ObjectId; the detail UI renders this value directly. |
| <code>images</code> | <code>ProductImage[]</code> | Ordered card, metadata, gallery, search, and cart imagery. |
| <code>variants</code> | <code>ProductVariant[]</code> | Active-option selection, price/SKU/image changes, cart identity, and checkout variant reference. |
| <code>attributes</code> | <code>ProductAttribute[]</code> | Descriptive detail rows only; they do not generate variant controls. |
| <code>customization</code> | <code>ProductCustomization</code> | Capability flags controlling text/image/Spotify inputs and backend order permissions. |
| <code>pricing</code> | <code>number</code> | Base/fallback price and backend list price-filter field. Frontend presentation assumes INR; Product itself has no currency field. |
| <code>seo</code> | <code>ProductSeo</code> | Detail metadata source. |
| <code>tags</code> | <code>string[]</code> | Detail chips, metadata fallback, text search, and related-product matching. |
| <code>ratings</code> | <code>ProductRating</code> | Average is displayed/sorted/filtered; distribution is retained but not rendered. |
| <code>reviewCount</code> | <code>number</code> | Rating context and rating-sort tiebreaker. |
| <code>isAvailable</code> | <code>boolean</code> | Product purchase gate and availability filter/badge. It is not a stock count. |
| <code>isFeatured</code> | <code>boolean</code> | Curated endpoint criterion; the list API has no featured filter. |
| <code>createdAt</code>, <code>updatedAt</code> | ISO date strings | New-arrival/newest ordering and future display/audit use. |

### Nested objects

| Object | Fields | Actual behavior |
| --- | --- | --- |
| <code>ProductImage</code> | <code>url</code>, optional <code>altText</code>, numeric <code>position</code> | Ascending <code>position</code> is the only primary/order rule. Equal positions retain stored order in modern stable sort implementations. |
| <code>ProductVariant</code> | optional <code>_id</code>, <code>sku</code>, optional <code>name</code>, attribute map, <code>price</code>, optional <code>imageUrl</code>, <code>isActive</code> | Frontend declares price required; backend declares it optional. Only active variants are defaults/selectable. |
| <code>ProductAttribute</code> | <code>name</code>, <code>values[]</code> | Rendered as a definition-list row. No relationship to variant combinations is enforced. |
| <code>ProductCustomization</code> | <code>text</code>, <code>images</code>, <code>spotifyLink</code> booleans | Flags enable optional shopper inputs. They are not the shopper-entered values. |
| <code>ProductSeo</code> | optional title, description, keywords, canonical URL | Used only by detail metadata. |
| <code>ProductRating</code> | average and numeric distribution map | Average is constrained to 0–5 in storage; distribution is not displayed. |

The public projection deliberately omits Product <code>status</code>, Product <code>stockReference</code>, and Variant <code>stockReference</code>. Only records with status <code>active</code> are returned. There is no <code>specifications</code> field; <code>attributes</code> is the implemented descriptive model.

### Example public Product

~~~json
{
  "_id": "66b1c191e25b504f8f123456",
  "productId": "AbC123xyz0",
  "name": "Handmade Memory Frame",
  "slug": "handmade-memory-frame",
  "shortDescription": "A handcrafted personalized frame.",
  "longDescription": "Made by hand for birthdays and anniversaries.",
  "category": "66b1c191e25b504f8f123450",
  "images": [
    {
      "url": "https://firebasestorage.googleapis.com/v0/b/example/o/frame-front.webp",
      "altText": "Memory frame, front view",
      "position": 0
    }
  ],
  "variants": [
    {
      "sku": "FRAME-8X6-BLACK",
      "name": "8 x 6 / Black",
      "attributes": { "size": "8 x 6", "color": "Black" },
      "price": 1499,
      "imageUrl": "https://firebasestorage.googleapis.com/v0/b/example/o/frame-black.webp",
      "isActive": true
    }
  ],
  "attributes": [
    { "name": "Material", "values": ["Wood", "Acrylic"] }
  ],
  "customization": { "text": true, "images": true, "spotifyLink": false },
  "pricing": 1299,
  "seo": {
    "title": "Personalized Handmade Memory Frame",
    "description": "A meaningful handcrafted photo gift.",
    "keywords": ["personalized frame", "handmade gift"],
    "canonicalUrl": "https://example.com/products/handmade-memory-frame"
  },
  "tags": ["anniversary", "personalized"],
  "ratings": { "average": 4.8, "distribution": { "5": 42, "4": 6 } },
  "reviewCount": 48,
  "isAvailable": true,
  "isFeatured": true,
  "createdAt": "2026-08-23T12:00:00.000Z",
  "updatedAt": "2026-09-10T08:30:00.000Z"
}
~~~

## 5. Data Flow

### Catalog lifecycle

1. The browser requests a URL such as <code>/products?category=...&sort=price_asc&page=2</code>.
2. the Products Server Component awaits <code>searchParams</code>, validates/defaults values, and forms <code>ProductListParams</code>.
3. It concurrently calls <code>productService.getProducts</code> and <code>categoryService.getCategories</code>.
4. Axios targets <code>NEXT_PUBLIC_API_URL</code>. On the server it sends no Firebase token; in a browser it may attach one.
5. NestJS transforms/validates <code>ProductQueryDto</code>. The repository adds <code>status: active</code>, executes list/count queries in parallel, applies the public projection, and sorts image arrays.
6. The global response interceptor wraps data in <code>{ success, timestamp, data }</code>.
7. Next.js renders cards and client filter/sort controls. A URL change starts a new server navigation.

### Product-detail and cart lifecycle

~~~mermaid
sequenceDiagram
    actor Shopper
    participant Next as Next.js detail route
    participant Service as productService
    participant API as Website NestJS Product API
    participant Mongo as MongoDB
    participant Hero as ProductHero client island
    participant Store as Redux StoreProvider
    participant Local as localStorage

    Shopper->>Next: GET /products/{slug}
    par Metadata
        Next->>Service: getProduct(slug) through React cache
    and Page render
        Next->>Service: getProduct(slug) through same cache
    end
    Service->>API: GET /products/{encoded slug}
    API->>Mongo: active product + public projection
    Mongo-->>API: document
    API-->>Next: success envelope
    Next-->>Shopper: server HTML + ProductHero payload
    Hero->>Local: restore per-product variant/customization draft
    Shopper->>Hero: choose variant/customize/add
    Hero->>Store: addItem(compact CartItem)
    Store->>Local: persist versioned hhk-cart
    Store-->>Shopper: toast + open cart drawer
~~~

No Product response transformation occurs in <code>productService</code>. Category responses are normalized from <code>_id/parent/ancestors</code> to <code>id/parentId/ancestorIds</code>, but embedded Product values returned from category endpoints pass through unchanged.

## 6. API Integration

Base URL is required at module evaluation through <code>NEXT_PUBLIC_API_URL</code>; one trailing slash is removed. The timeout defaults to 15 seconds. Axios uses JSON headers, <code>withCredentials: true</code>, encoded path segments, AbortSignal support, and a normalized <code>ApiError</code>.

### Public Product endpoints

| Method and URL | Query | Actual response data | Called by |
| --- | --- | --- | --- |
| <code>GET /products</code> | Full Product list query | <code>{ products, pagination }</code> | Catalog, full search, header suggestions, <code>useProducts</code> |
| <code>GET /products/:slug</code> | None | One Product | Detail page, <code>useProduct</code> |
| <code>GET /products/featured</code> | <code>limit</code>, default 12, max 50 | **Product array** | Home featured hook/shelf |
| <code>GET /products/new-arrivals</code> | <code>limit</code>, default 12, max 50 | **Product array** | Home new-arrivals hook/shelf |
| <code>GET /products/related/:id</code> | <code>limit</code>, default 12, max 50 | Product array | Detail Related Products, <code>useRelatedProducts</code> |
| <code>GET /categories/:slug/products</code> | List query except category | <code>{ products, pagination }</code> | Category detail page, category hook |

Every Product response declares <code>Cache-Control: public, max-age=60, s-maxage=300</code>. Category metadata endpoints use longer 300/900-second headers. The client service itself has no HTTP response cache adapter.

### List query parameters

| Parameter | Type/default | Backend behavior |
| --- | --- | --- |
| <code>page</code> | integer, default 1, minimum 1 | Computes <code>skip = (page - 1) * limit</code>. |
| <code>limit</code> | integer, default 20, 1–100 | Storefront catalog/search uses 24; suggestions use 5. |
| <code>search</code> | string, max 100 | Mongo <code>$text</code> search over name, public ID, descriptions, tags, and Variant SKU. |
| <code>category</code> | Mongo ObjectId | Exact category in <code>/products</code>; category endpoint internally supplies root plus all active descendants. |
| <code>minPrice</code>, <code>maxPrice</code> | nonnegative number | Inclusive range over base <code>pricing</code>. <code>maxPrice</code> must be at least <code>minPrice</code>. |
| <code>rating</code> | number 0–5 | Requires <code>ratings.average >= rating</code>. UI offers 1+, 2+, 3+, and 4+. |
| <code>available</code> | literal <code>true</code> or <code>false</code> | Exact <code>isAvailable</code> match. UI only sends <code>true</code>; false means no filter. |
| <code>sort</code> | <code>newest</code> default, <code>price_asc</code>, <code>price_desc</code>, <code>rating</code> | Newest uses <code>createdAt desc</code>; a text search with newest uses text relevance; rating uses average then review count descending. |

<code>isFeatured</code>/<code>featured</code> is not a list parameter. Featured products are exposed only through the dedicated endpoint.

### Request/response examples

~~~http
GET /products?page=2&limit=24&search=frame&category=66b1c191e25b504f8f123450&minPrice=500&maxPrice=2000&rating=4&available=true&sort=price_asc
Accept: application/json
~~~

~~~json
{
  "success": true,
  "timestamp": "2026-09-15T10:00:00.000Z",
  "data": {
    "products": [],
    "pagination": {
      "page": 2,
      "limit": 24,
      "total": 30,
      "totalPages": 2
    }
  }
}
~~~

~~~http
GET /products/handmade-memory-frame
~~~

~~~json
{
  "success": false,
  "timestamp": "2026-09-15T10:00:00.000Z",
  "error": {
    "code": "PRODUCT_NOT_FOUND",
    "message": "Product not found"
  }
}
~~~

### Error and retry behavior

The Product exception filter maps 400-class validation to <code>VALIDATION_ERROR</code>, 401 to <code>UNAUTHORIZED</code>, 404 to <code>PRODUCT_NOT_FOUND</code>, 409 to <code>PRODUCT_CONFLICT</code>, and unexpected failures to a redacted <code>INTERNAL_SERVER_ERROR</code>. <code>parseApiError</code> understands both this nested error and the application's flat global error shape.

- Server-rendered routes rely on their route error boundaries and do not auto-retry.
- TanStack Query defaults to two retries. Header suggestions override this to one retry.
- Related Products catches every error and omits the entire section.
- Product service calls accept a signal; client query hooks forward it. Current Server Component calls do not supply one.

### Confirmed contract drift

The backend returns bare arrays for Featured and New Arrivals, while the frontend types both as <code>ApiResponse&lt;PaginatedResponse&lt;Product&gt;&gt;</code> and reads <code>data.data.products</code>. With the audited backend, those shelves resolve to an empty array at runtime. This is a present defect, not an alternative supported response shape.

## 7. Product Listing Page

The full catalog route performs one Product list request and one Category list request concurrently. A Category request failure is intentionally converted to an empty list so products can still render; a Product request failure activates the route error boundary.

| Concern | Implementation |
| --- | --- |
| Initial loading | Segment-level skeleton preserves header, filter rail, and card-grid geometry. |
| Page size | Fixed at 24. There is no page-size selector. |
| Pagination | Link-based numbered pagination; first, last, current±1 pages plus ellipses. There is no infinite scroll. |
| Sorting | Client <code>SortSelect</code> writes URL state, deletes <code>page</code>, and requests a new server render. |
| Grid | Two columns by default, three at <code>lg</code>, four at <code>xl</code>. First four Product cards are marked priority. |
| Empty state | “No products found,” explanatory text, and a Clear Filters link. |
| Errors | Branded segment error with retry/home controls; retry is currently wired to the wrong Next 16 prop. |
| Refresh behavior | URL navigations use <code>scroll: false</code>; server data is replaced after navigation. No prior-result client cache is rendered while waiting. |

Each card sorts images by position, shows the first image, cross-fades the second on hover, displays the first active Variant's price or base price, shows a rating only when average is positive, and marks unavailable products. It contains detail and wishlist actions. Although a quick-add <code>ProductCardCartButton</code> exists, <code>ProductCard</code> does not render it.

## 8. Product Detail Page

<code>/products/[slug]</code> is divided into a Server Component shell and one interactive Client Component island.

~~~mermaid
flowchart TD
    Page[Product detail page] --> Hero[ProductHero]
    Hero --> Gallery[ProductGallery]
    Hero --> Info[ProductInfo]
    Info --> Price[Price]
    Info --> Available[Availability]
    Info --> Variant[VariantSelector]
    Info --> Inputs[CustomizationInputs]
    Info --> Wish[ProductWishlistButton]
    Info --> Share[ShareButton]
    Info --> Mobile[StickyMobileCTA]
    Page --> Trust[TrustBadges]
    Page --> Delivery[DeliveryInfo]
    Page --> Description[Description]
    Page --> Details[Customization detail rows]
    Page --> Related[RelatedProducts]
    Related --> Cards[ProductCard]
~~~

### Rendered sections

| Section | Source and interactions |
| --- | --- |
| Gallery | Starts with the selected Variant image if it is unique, otherwise Product images sorted by position. Provides thumbnails, left/right keyboard selection, touch swipe over 45 px, an image count, and desktop hover zoom. |
| Basic information | Category value, Product name, optional short description, average rating, and review count. The category value is currently the raw public category identifier. |
| Pricing | Selected Variant price when defined; otherwise <code>product.pricing</code>. Formatted as whole-number INR. There is no compare-at price or discount display. |
| Availability | <code>product.isAvailable</code> plus the existence of an active selected Variant when any Variant exists. No quantity/stock number is available. |
| Variant selector | Dynamically builds a fieldset for every unique key in Variant attribute maps and selects a matching active Variant. SKU appears after selection. |
| Interactive customization | Optional text, images, and Spotify fields controlled by server capability flags. Draft changes persist per product. |
| Actions | Desktop Add to Bag, Wishlist, Share, and a mobile sticky Add to Bag bar. A successful add preflights storage, dispatches Redux, shows a toast, and opens the cart drawer. |
| Tags | Optional list of Product tags. |
| Trust and delivery | Static selling/support statements; they do not call services. |
| Long description | Optional escaped text with line breaks preserved. |
| Attributes/capabilities | Definition list combining Product attributes and enabled customization capabilities. There is no separate specifications model. |
| Related products | Server-fetches four matches by source Mongo <code>_id</code>; omits the section on error or empty response. |

### Related-product selection

The backend loads the active source Product's category and tags, then returns other active products whose category matches or whose tag is in the source tag list. Results sort by rating average and then review count, both descending. Related results do not explicitly require <code>isAvailable: true</code>.

## 9. Search System

There are three search entry points, all backed by <code>GET /products?search=...</code>; no backend <code>/search</code> endpoint exists.

| Entry point | Trigger | Behavior |
| --- | --- | --- |
| Header combobox | 300 ms after input changes | <code>useProducts({ search, limit: 5 })</code>; enabled only for nonblank text; 30 s stale time; one retry. |
| Full search route | Submit/View all to <code>/search?q=...</code> | Server maps <code>q</code> to <code>search</code>, trims/slices it to 100 characters, and requests page 1–n with limit 24. |
| Catalog filter search | Explicit Apply Filters | Stores <code>search</code> directly in the <code>/products</code> URL; also capped at 100 by input/parser. |

The backend uses a weighted MongoDB text index:

| Field | Weight |
| --- | ---: |
| <code>name</code> | 10 |
| <code>productId</code> | 8 |
| <code>variants.sku</code> | 8 |
| <code>tags</code> | 5 |
| <code>shortDescription</code> | 3 |
| <code>longDescription</code> | default |

When <code>search</code> is present with the default <code>newest</code> sort, the repository actually sorts by Mongo text score. Choosing price or rating replaces relevance ordering.

~~~mermaid
flowchart LR
    Type[User types in header] --> Timer[300 ms debounce]
    Timer --> Key[Query key: products/list/params]
    Key --> API[GET /products?search=term&limit=5]
    API --> State{Query state}
    State -->|loading or input ahead of debounce| Skeleton[Suggestion skeleton]
    State -->|error| Retry[Inline Retry]
    State -->|empty| Empty[No products found]
    State -->|success| Options[Up to 5 options + View all]
    Options -->|select Product| Detail[/products/slug]
    Options -->|View all or submit| Full[/search?q=term]
    Full --> Server[Server-rendered 24-item results]
~~~

### Interaction and URL synchronization

- Arrow Up/Down cycles through results plus “View all”; Enter selects the highlighted option or navigates to full results; Escape closes; outside mouse-down closes.
- On <code>/search</code>, <code>UrlSyncedSearch</code> initializes the header from <code>q</code> and keys the input by path/query so navigation remounts it.
- Typing alone never updates the page URL. Only submit, result selection, and View All navigate.
- Full-result pagination retains <code>q</code> and removes page 1 from the generated URL.
- A blank/whitespace full search performs no API call and shows the same empty prompt as zero results.
- The header input has no <code>maxLength</code>. A term longer than the backend's 100-character limit produces an inline suggestion error, even though the full results route later truncates it.

## 10. Filter System

### Supported controls

| Filter | UI values | URL/API value | Reset behavior |
| --- | --- | --- | --- |
| Search | Free text, max 100 on catalog | <code>search</code> | Removed |
| Category | Active categories as radio options | Category Mongo ID in <code>category</code> | All categories/removes parameter |
| Rating | Any, 1+, 2+, 3+, 4+ | Numeric <code>rating</code> | Removed |
| Availability | All or In stock | <code>available=true</code> | False means parameter removed; unavailable-only is not exposed |
| Minimum/maximum price | Nonnegative number inputs | <code>minPrice</code>/<code>maxPrice</code> | Removed |
| Sort | Newest, price ascending/descending, rating | <code>sort</code>; newest is omitted from URL by SortSelect | Newest |
| Featured | No functional catalog control | Not accepted by list DTO | Dedicated Featured endpoint only |

### State flow

~~~mermaid
flowchart TD
    URL[Current URL search parameters] --> Parse[parse/default/sanitize]
    Parse --> Initial[ProductFilters initialValues + SortSelect value]
    Initial --> Draft[Local controlled draft]
    Draft --> Apply[Apply submit]
    Apply --> Params[Update known parameters and remove page]
    Params --> Push[router.push with scroll false]
    Push --> RSC[New Server Component render]
    RSC --> API[Combined backend query]
    Clear[Clear filters] --> Bare[Push current pathname with no query]
~~~

All filters are combined in one Mongo query. For example:

~~~text
/products?search=frame&category=66b1c191e25b504f8f123450&rating=4&available=true&minPrice=500&maxPrice=2000&sort=price_asc&page=2
~~~

Applying or changing sort removes <code>page</code>, returning to page 1. Pagination preserves the other first-valued query parameters. Clearing pushes the current pathname without a query and does not scroll to the top.

Price filtering operates on Product base <code>pricing</code>, while cards may display the first active Variant's price. A Product can therefore display a value outside the selected price range. The UI also does not reject <code>minPrice > maxPrice</code>; the backend validation error reaches the route error boundary.

On category pages, the backend—not the client—expands the category into active descendants. <code>parseCatalogQuery(raw, false)</code> deliberately omits a category parameter. However, <code>ProductFilters showCategory={false}</code> currently hides the Search field rather than the Category field, and still renders an empty “Category / All categories” group.

## 11. Variant System

### Initialization and selection

1. <code>ProductHero</code> chooses the first Variant where <code>isActive</code> is true.
2. After hydration it reads <code>product-customization-{productId || _id}</code>.
3. A stored SKU is restored only when it still identifies an active Variant; otherwise the first active Variant remains.
4. <code>VariantSelector</code> derives option-group names from the union of all Variant attribute keys.
5. For a clicked attribute/value, it first seeks an active Variant matching the clicked value plus the currently selected values across every group. If none exists, it falls back to the first active Variant containing the clicked pair.
6. Values for which no active match exists are disabled.

~~~json
[
  {
    "sku": "FRAME-8X6-BLACK",
    "name": "8 x 6 / Black",
    "attributes": { "size": "8 x 6", "color": "Black" },
    "price": 1499,
    "imageUrl": "https://example.com/black.webp",
    "isActive": true
  },
  {
    "sku": "FRAME-8X6-WHITE",
    "name": "8 x 6 / White",
    "attributes": { "size": "8 x 6", "color": "White" },
    "price": 1399,
    "isActive": false
  }
]
~~~

### Downstream effects

| Effect | Rule |
| --- | --- |
| SKU | Selected SKU is displayed, stored in the draft, snapped into the cart, and intended for checkout fallback. |
| Price | <code>selectedVariant.price ?? product.pricing</code>. |
| Availability | A Variant-bearing Product requires an active selection. All-inactive variants make it unpurchasable. |
| Gallery | Variant <code>imageUrl</code> is selected. If it is not already in Product images, the gallery prepends it with synthetic position -1. |
| Cart key | Non-customized line uses <code>productId::variantSku</code>; personalized lines use a UUID. |
| Default card price | First active Variant price, otherwise base price. Cards do not label this as “from.” |

There is no stock quantity, inventory request, Variant default flag, or Variant-specific availability count. <code>isActive</code> is the only public Variant gate. A Variant with no attributes is still selected by default but renders no Variant selector.

If the user selects an image-bearing Variant and then selects a Variant without an image, <code>selectVariant</code> does not clear <code>galleryImage</code>; the previous Variant image remains visible. This is an implementation defect.

## 12. Image Handling

### Product images

- The Product API accepts stored URLs without frontend transformation; operationally these are commonly Firebase URLs, but the public contract permits any string URL from the database.
- The backend reorders every public Product's <code>images</code> array by ascending <code>position</code>. The frontend defensively sorts again in cards, metadata, search suggestions, and cart creation.
- <code>ProductCard</code> uses the first image and optional second hover image; missing images show text.
- <code>ProductGallery</code> uses <code>/images/utils/no-image.jpg</code> only when no Product or Variant image exists.
- Cart lines use the Variant image, then saved Product image, then the same static placeholder.

### Next Image behavior

| Component | Sizing/loading behavior |
| --- | --- |
| Product card/grid | <code>fill</code>, responsive <code>sizes</code>; first four catalog/search cards receive <code>priority</code>; hover image is non-priority. |
| Product gallery | Fixed aspect ratio, <code>fill</code>, <code>sizes</code> of 100vw/56vw; visual first image is priority. Every gallery image remains mounted and opacity switches. |
| Gallery thumbnails | <code>fill</code>, <code>sizes=80px</code>. |
| Search suggestion | <code>fill</code>, <code>sizes=56px</code>; empty source leaves a muted box. |
| Cart | <code>fill</code>, 88 or 112 px sizes. |
| Customization preview | <code>unoptimized</code>, 96 px size; File/data URL is converted to an object URL and revoked on cleanup. |

<code>next.config.ts</code> permits <code>http://**</code> and <code>https://**</code>. This allows all backend-provided remote sources through the optimizer but does not constrain them to Firebase or a Harsh Hasthkala host.

No Product image component implements an <code>onError</code> source swap, blur placeholder, or broken-URL fallback. Missing-source fallbacks exist; network/decode failure fallbacks do not.

### Shopper customization images

Selection accepts browser-reported JPEG, PNG, WebP, and GIF MIME types. <code>FileReader.readAsDataURL</code> creates the stored draft; duplicate data URLs are removed. There is no selection-time count or byte limit. Checkout later converts each non-uploaded data URL to a Blob, applies a 20 MiB per-image limit, uploads to <code>custom_images/{temporaryOrderId}/{encodedCartKey}-{index}.{extension}</code>, and resolves a Firebase download URL. Upload timeout is 90 seconds; Firebase retry windows are 60/30 seconds.

## 13. LocalStorage Cart Integration

The Product module uses two independent browser stores:

| Key | Shape | Purpose |
| --- | --- | --- |
| <code>hhk-cart</code> | <code>{ version: 1, items: CartItem[] }</code> | Persistent, validated cart snapshots. |
| <code>product-customization-{productId}</code> | <code>StoredProductCustomization</code> | In-progress Variant SKU and customization draft for one Product. |

### Add to cart

<code>createCartItem</code> rejects a missing canonical <code>_id</code>, unavailable Product, missing required Variant, or inactive Variant. It snapshots only name, slug, image, effective price, Variant data, quantity 1, and server-enabled nonempty customization.

- Non-customized identity is <code>{productId}::{variantSku or empty}</code>. Re-adding merges quantity up to 99 and replaces snapshots.
- Any nonempty enabled customization adds a random UUID <code>id</code>, so separately personalized copies remain separate lines.
- Product detail predicts the next Redux state and writes it before dispatch. A quota/storage failure prevents the add.
- The currently unused Product-card quick-add dispatches first and relies on the provider's later persistence attempt.

### Quantity and persistence

- Increment/decrement actions clamp quantity to 1–99; decrementing 1 removes the line.
- <code>updateQuantity</code> removes a line for non-finite or less-than-one input.
- Selectors compute item count and subtotal from snapshot Variant price or Product price. Savings is hard-coded to zero.
- <code>StoreProvider</code> hydrates in an effect to avoid server/client mismatch, validates every restored field, discards invalid entries, clamps quantity, migrates legacy customization, and merges duplicate non-personalized keys.
- Every subsequent cart-array change writes the full versioned snapshot. Refresh restores it.
- When the last cart line for a Product disappears, the provider clears that Product's draft and emits <code>hhk:customization-cleared</code> so a mounted detail page resets in the same tab.

~~~json
{
  "version": 1,
  "items": [
    {
      "id": "f4ac34ae-39e7-4f22-bb7f-f34c2da0b8aa",
      "productId": "AbC123xyz0",
      "variantSku": "FRAME-8X6-BLACK",
      "quantity": 1,
      "product": {
        "name": "Handmade Memory Frame",
        "slug": "handmade-memory-frame",
        "image": "https://example.com/black.webp",
        "price": 1499
      },
      "selectedVariant": {
        "sku": "FRAME-8X6-BLACK",
        "name": "8 x 6 / Black",
        "attributes": { "size": "8 x 6", "color": "Black" },
        "price": 1499,
        "imageUrl": "https://example.com/black.webp"
      },
      "customization": {
        "text": "Happy Anniversary",
        "images": ["data:image/png;base64,..."]
      }
    }
  ]
}
~~~

### Checkout handoff

<code>prepareOrderItems</code> uploads pending images, replaces successful sources in Redux/storage, validates Spotify URLs, and emits only Product identity, Variant identity/SKU, quantity, and optional customization. No client totals are sent. The NestJS order service is intended to reload Products and calculate price authoritatively.

The present identifier contracts are incompatible: cart creation prefers the ten-character public <code>productId</code>, while <code>CreateOrderItemDto.productId</code> requires a Mongo ObjectId and the order query looks up <code>_id</code>. Public Variants have no <code>_id</code>, so the client emits <code>variantSku</code>, which <code>CreateOrderItemDto</code> does not define and the global whitelist rejects. See Known Limitations.

## 14. Components

### Component reference

| Component | Props | State/dependencies | Responsibility |
| --- | --- | --- | --- |
| <code>ProductCard</code> | <code>product</code>, optional <code>label</code>, optional <code>priority</code> | Stateless; Product type, Image, Link, wishlist, default-Variant helper | Ordered imagery, detail links, effective price, availability label, rating. |
| <code>ProductCardCartButton</code> | <code>product</code> | Redux dispatch, cart helper, toast, UI modal | Quick-add for Variant-free Products or Options link. Currently unused. |
| <code>ProductShelf</code> | <code>kind: featured &#124; new</code> | Both shelf hooks (one disabled), query status | Loading/error/empty/success states and eight-card layout. |
| <code>ProductSkeleton</code>/<code>ProductGridSkeleton</code> | None | Stateless | Stable loading geometry. |
| <code>ProductGrid</code> | <code>products</code>, optional <code>clearHref</code> | Stateless | Shared responsive cards and empty state. |
| <code>ProductFilters</code> | categories, initial values, optional <code>showCategory</code> | Local values, pathname/router/search params, native dialog ref | Desktop sticky filter form and mobile modal; writes URL only on Apply/Clear. |
| <code>FilterFields</code>/<code>FilterRadio</code> | Internal filter props | Controlled by ProductFilters | Search/category/rating/availability/price controls. |
| <code>SortSelect</code> | <code>value</code> | Router/path/search params | Rewrites sort, resets page, preserves other query state. |
| <code>CatalogPagination</code> | pagination, base path, raw search params | Stateless | Accessible-looking numbered links with ellipses and previous/next. |
| <code>ProductHero</code> | <code>product</code> | Variant, gallery image, customization, restored flag; storage/toast | Coordinates the complete interactive detail experience. |
| <code>ProductGallery</code> | images, name, optional Variant image | Active index, touch-start ref, memoized gallery | Image ordering, fallback, swipe, thumbnails, keyboard switching. |
| <code>ProductInfo</code> | Product, selected Variant/change callback, customization/change callback | Added/preparing flags; Redux cart/UI; toasts | Detail copy, purchase rules, inputs, actions, tags, and mobile CTA. |
| <code>VariantSelector</code> | variants, selected Variant, <code>onSelect</code> | Derived active variants/keys/matches | Dynamic option groups and combination matching. |
| <code>Price</code> | number | Stateless, module-level INR formatter | Whole-number INR output. |
| <code>Availability</code> | boolean | Stateless | In-stock/currently-unavailable message. |
| <code>CustomizationInputs</code> | Product ID, capability flags, draft, change/reset/preparing callbacks | File errors, reading state, pending files, refs | Optional text/image/Spotify controls and immediate draft persistence. |
| <code>CustomizationImage</code> | string or File source, alt | Blob preview state/effect | Safe local preview lifecycle; unoptimized Image output. |
| <code>Customization</code> | capability flags and Product attributes | Stateless derived rows | Read-only details/capabilities definition list. |
| <code>Description</code> | optional description | Stateless | Optional long-form story. |
| <code>RelatedProducts</code> | <code>productMongoId</code> | Async Server Component | Fetches four related cards; fails closed by rendering null. |
| <code>RelatedProductsSkeleton</code> | None | Stateless | Suspense placeholder. |
| <code>StickyMobileCTA</code> | name, price, available, added, add callback | Stateless | Fixed mobile price/purchase action. |
| <code>ShareButton</code> | name and short description | Busy state/ref; Web Share, Clipboard, selection fallback, toast | Shares/copies the current Product URL and restores focus after legacy copy. |
| <code>DeliveryInfo</code>/<code>TrustBadges</code> | None | Stateless | Static merchandising and reassurance content. |
| <code>Search</code>/<code>SearchInput</code> | optional ignored <code>compact</code>; initial value internally | Input/debounce/open/highlight state, Query hook, router, outside-click ref | Global Product search and suggestions. |
| <code>CartLineItem</code> | item, optional compact/navigation callback | Redux dispatch | Product link/image, Variant/customization display, remove and quantity controls. |
| <code>CartDrawer</code> | None | Modal state, hydration/items selectors, focus ref | Global Product cart sidebar. |
| <code>CartPage</code>/<code>CartSummary</code> | Summary has optional drawer/navigation props | Redux selectors/dispatch | Full cart, totals, clear, and checkout modal trigger. |
| <code>CheckoutModal</code> | None | React Hook Form/Zod, upload/submission refs/state, Redux | Product order handoff, image upload, idempotency, and success clearing. |

### Typical composition

~~~tsx
// Server Component
const product = await getProduct(slug);
return <ProductHero product={product} />;

// ProductHero client island
<ProductGallery images={product.images} name={product.name} variantImage={galleryImage} />
<ProductInfo
  product={product}
  selectedVariant={variant}
  onVariantChange={selectVariant}
  customization={customization}
  onCustomizationChange={setCustomization}
/>
~~~

## 15. Hooks

Every Product hook is a Client Component hook built on TanStack Query. Return types are inferred from the service, so they currently include Axios response wrappers rather than unwrapped domain data.

| Hook | Parameters | Key / return | Internal behavior and current use |
| --- | --- | --- | --- |
| <code>useProducts</code> | optional list params and query options | <code>products.list(params)</code>; Query result of list Axios response | Forwards cancellation signal. Used by global suggestions. |
| <code>useProduct</code> | slug and query options | <code>products.detail(slug)</code> | Enabled only for nonblank slug unless explicitly disabled. Currently no importer outside its barrel. |
| <code>useFeaturedProducts</code> | optional limit params/options | <code>products.featured(params)</code> | Used by ProductShelf; inherits global cache/retry policy. |
| <code>useNewArrivals</code> | optional limit params/options | <code>products.newArrivals(params)</code> | Used by ProductShelf. |
| <code>useRelatedProducts</code> | Product ID, optional limit/options | <code>products.related(id, params)</code> | Enabled only for nonblank ID. Current detail page uses the Server Component service directly, so the hook is unused. |
| <code>useAppInitialization</code> | None | App initialization state | Health-checks, then prefetches categories/tree/featured/new arrivals. Prefetch keys omit the shelf's <code>{ limit: 8 }</code>, so they do not warm those exact queries. |
| <code>useAppDispatch</code>/<code>useAppSelector</code> | Standard typed Redux args | Typed store hooks | Used by ProductInfo, cart, checkout, wishlist, and UI modal controls. |

Example:

~~~tsx
const query = useProducts(
  { search: debouncedQuery, limit: 5 },
  { enabled: debouncedQuery.length > 0, staleTime: 30_000, retry: 1 },
);
const products = query.data?.data.data.products ?? [];
~~~

## 16. Services

### Product service

<code>productService</code> is an object with five GET helpers. Each accepts optional request parameters plus <code>{ signal }</code>, uses a path from <code>ENDPOINTS</code>, and returns the Axios response. It does not retry, unwrap, validate, normalize, or cache data itself.

| Method | Endpoint | Declared data type | Actual notes |
| --- | --- | --- | --- |
| <code>getProducts</code> | <code>/products</code> | Paginated Products | Matches backend. |
| <code>getProductBySlug</code> | <code>/products/{encodedSlug}</code> | Product | Matches backend. |
| <code>getFeaturedProducts</code> | <code>/products/featured</code> | Paginated Products | Backend returns Product array; declaration is wrong. |
| <code>getNewArrivals</code> | <code>/products/new-arrivals</code> | Paginated Products | Backend returns Product array; declaration is wrong. |
| <code>getRelatedProducts</code> | <code>/products/related/{encodedId}</code> | Product array | Matches backend. |

### Shared API client

- <code>api.ts</code> creates Axios with base URL, timeout, credentials, and JSON headers.
- Request interceptors log only in development and asynchronously attach a Firebase ID token only in the browser.
- Response errors become one <code>ApiError</code> with message, status, code, payload, cancellation flag, and cause.
- The 401 handler is intentionally empty; Product queries do not clear an invalid session.
- Path factories encode slug/ID segments. Query parameters are serialized by Axios.

### Backend service/repository

<code>ProductService</code> owns response pagination and not-found behavior. <code>ProductRepository</code> owns database access and uses <code>lean()</code> public projections. List data and count execute concurrently. Related and curated endpoints return arrays directly.

The constants in <code>product-cache.constant.ts</code> define a 300-second TTL and key builders, but no module imports them. The only implemented server cache behavior is the HTTP <code>Cache-Control</code> header.

## 17. State Management

| State category | Owner | Lifetime and rationale |
| --- | --- | --- |
| Catalog Product data | Server Component locals | Exists for one render/navigation. Keeps public discovery server-rendered and avoids shipping request orchestration to the browser. |
| Filter/sort/page state | URL search parameters | Shareable, back/forward compatible, crawlable, and the source of truth for backend queries. ProductFilters keeps an unsaved local draft until Apply. |
| Header suggestions/home shelves | TanStack Query | Client caching, cancellation, retries, and request deduplication for globally interactive UI. |
| Selected gallery image | <code>ProductGallery.useState</code> | Ephemeral view choice; resets when the keyed Variant gallery image changes. |
| Variant and customization | <code>ProductHero.useState</code> plus Product draft storage | Immediate UI state with cross-refresh restoration. |
| Cart | Redux <code>cart</code> slice | Shared by Product detail, header/cart drawer, cart route, and checkout. |
| Cart persistence | <code>hhk-cart</code> localStorage snapshot | Guest cart survives refresh without a cart backend. |
| Modal state | Redux <code>ui</code> slice | Coordinates Product Add to Bag with global cart/checkout overlays. |
| Server state | MongoDB through ProductRepository | Authoritative visibility, price, availability, Product content, and related matching. |

Product data is not stored in Redux. There is no normalized entity cache connecting server-rendered catalog/detail pages to the client Query cache. Cart entries are deliberate snapshots, not live Product objects; a price or availability change is not reflected until backend order validation.

## 18. Utilities

### Product/domain utilities

| Utility | Location | Behavior |
| --- | --- | --- |
| <code>sortProductImages</code> | <code>types/product.ts</code> | Copies and sorts by ascending position; never mutates API input. |
| <code>getDefaultCartVariant</code> | <code>features/cart/store/cart-item.ts</code> | Returns the first active Variant. |
| <code>createCartItem</code> | Same | Enforces client purchase gates and creates a compact, optionally personalized CartItem. |
| <code>getCartItemKey</code> | <code>cart-slice.ts</code> | UUID for personalized lines; otherwise <code>productId::variantSku</code>. |
| Cart selectors | <code>cart-selectors.ts</code> | Memoized item count, subtotal, emptiness, line/quantity lookup; savings is always zero. |
| <code>normalizeCustomization</code> | <code>product-customization.storage.ts</code> | Converts unknown/legacy message/image shapes to canonical optional text/images/Spotify values. |
| <code>isSpotifyLink</code> | Same | Accepts HTTPS Spotify track or playlist links with optional <code>open.</code>. |
| Product draft read/write/clear/key helpers | Same | Safely restore/default, throw clear quota messages on writes, clear, and notify mounted same-tab detail UI. |
| <code>prepareOrderItems</code> | <code>checkout-customization.ts</code> | Normalizes customizations, uploads only non-Firebase sources, records partial successes, and builds the order-item payload. |
| <code>uploadCustomizationImage</code> | <code>lib/firebase/storage.ts</code> | Validates data-image input, converts to Blob, limits 20 MiB, uploads resumably, enforces a 90-second outer timeout. |

### Catalog/UI utilities

| Utility | Location | Behavior |
| --- | --- | --- |
| <code>parseCatalogQuery</code> | <code>lib/catalog-query.ts</code> | Takes first repeated value, caps search to 100, validates range primitives/rating/sort/page, fixes limit at 24, and returns API params plus UI values. |
| Products-page <code>parseQuery</code> | <code>app/products/page.tsx</code> | A near-duplicate of <code>parseCatalogQuery</code>. |
| Pagination <code>pageHref</code> | <code>CatalogPagination.tsx</code> | Preserves first nonempty query values except page, omitting page when 1. |
| Variant <code>label</code>/<code>displayValue</code> | <code>VariantSelector.tsx</code> | Humanizes snake/kebab attribute names and displays x-separated dimensions with ×. |
| Module-level currency formatters | ProductCard, Search, Price, CartLineItem, CartSummary | Format direct Product prices as INR; most suppress fractional digits. |
| <code>copyWithSelection</code> | <code>ShareButton.tsx</code> | Legacy clipboard fallback that preserves focus and the user's prior text selection. |
| Query-key factories | <code>lib/queryKeys.ts</code> | Stable hierarchical keys for list/detail/featured/new/related and category data. |

### Backend helpers

| Helper | Behavior |
| --- | --- |
| <code>ProductRepository.buildFilter</code> | Forces active status and composes search/category/rating/availability/base-price filters. |
| <code>ProductRepository.getSort</code> | Maps the four sort enums and uses text relevance for default searched results. |
| <code>ProductRepository.orderImages</code> | Nonmutating ascending image order at every public read boundary. |
| <code>IsValidPriceRange</code> | Class-validator decorator enforcing maximum price at least minimum price. |
| <code>ObjectIdValidationPipe</code> | Protects related-product ID lookups before ObjectId construction. |
| <code>ResponseInterceptor</code> | Creates the standard success envelope. |
| <code>ProductExceptionFilter</code> | Creates Product-specific error envelopes and redacts unknown server errors. |

## 19. Performance Optimizations

### Implemented

| Optimization | Evidence/effect |
| --- | --- |
| Server Components | Catalog, category, search, detail, and related UI fetch/render without client list orchestration. |
| Parallel requests | Catalog loads Products/categories together; category loads children/products together; repository list/count runs together. |
| Request memoization | React <code>cache</code> deduplicates the Axios detail call used by metadata and page during one render. |
| Suspense | Related Products stream behind a focused skeleton; route loading files preserve layout. |
| Pagination | Catalog/search/category cap normal page payloads at 24; curated and related endpoints have limits. |
| Database indexes | Active/category/newest, price, rating, availability, featured, slug, Variant SKU, and weighted text search indexes support public queries. |
| Public projection and lean reads | Private/unneeded fields are excluded and Mongoose documents are not hydrated. |
| Image layout | Next Image, explicit aspect ratios, responsive sizes, and selective priority reduce shifts and excess bytes. |
| Query caching | 60-second global stale time, five-minute retention, cancellation, retry policy, no window-focus refetch. Header search uses a 30-second stale time. |
| Dynamic loading | Checkout modal and responsive Header variants are dynamically imported. |
| Scroll handler throttling | Desktop/mobile headers use one <code>requestAnimationFrame</code> update per scroll frame. |
| Storage upload reuse | Successful customization uploads replace local data URLs, so an order retry uploads only failures. |
| HTTP hints | Product API sends 60-second browser and 300-second shared cache directives; server enables compression. |

### Future Improvements

These are improvements, not claims about current behavior:

1. Align Featured/New Arrival response types and use identical prefetch/shelf keys so prefetching is effective.
2. Use the shared catalog parser from the Products route instead of maintaining duplicate logic.
3. Add an actual application/Next data-cache strategy or remove unused Product cache constants; define invalidation after Dashboard writes.
4. Replace <code>Array.from({ length: totalPages })</code> pagination with constant-size window calculation for very large catalogs.
5. Restrict Image <code>remotePatterns</code> to owned Firebase/CDN hosts and paths.
6. Add image error fallbacks and consider blur placeholders from the media pipeline.
7. Profile mounting every full-size gallery Image and render/preload only the active/adjacent images if large galleries become expensive.
8. Add a supported Featured catalog query or point the Featured CTA to a dedicated route.
9. Reconcile base-price filtering with Variant-price display, either through backend effective-price fields or explicit “from” semantics.
10. Add automated service/repository/route/component tests for the Product paths described below.

## 20. Error Handling

| Failure | Current user experience |
| --- | --- |
| Product list network/API failure | <code>products/error.tsx</code> shows a branded message, Retry, and Go Home. The Retry callback name is currently wrong for Next 16. |
| Search failure | <code>search/error.tsx</code> shows Search Unavailable and Retry; it has the same callback issue. |
| Detail <code>PRODUCT_NOT_FOUND</code> | <code>loadProduct</code> calls <code>notFound()</code>; user receives the Product-specific missing state and catalog link. |
| Other detail failure | Product error boundary offers working <code>unstable_retry</code> and Browse Products. |
| Related failure | Silently removes Related Products, preserving the rest of detail. |
| Header suggestion failure | Inline “Search couldn't be loaded” plus <code>query.refetch()</code>. Old suggestions are not rendered as results during the error. |
| Home shelf failure | Static explanatory card with manual query refetch. |
| Empty list/search | Purpose-built empty states; full catalog/category includes a clear link, dedicated search asks for another keyword. |
| Missing image source | Card text or static placeholder depending on context. |
| Broken image request | No <code>onError</code> fallback; broken media may remain. |
| Invalid Variant/unavailable Product | Add controls disable where derivable; Add also validates and shows a toast. |
| Invalid Spotify URL | Inline field error and Add toast; checkout revalidates. |
| Customization FileReader/storage failure | Inline image error or deduplicated toast; pending add is blocked while reading. |
| Cart storage corruption | Invalid entries are ignored; parse/read failures produce an empty cart and development log only. |
| Cart storage quota | Detail preflight prevents Add and shows a clear toast; provider persistence errors also toast. |
| Checkout upload/order failure | Checkout remains open, cart/details stay, successful uploads remain replaced, and contextual error text is shown. |
| Unknown backend error | Product filter returns a generic redacted 500; Axios converts it to <code>ApiError</code>. |

There is no global Product telemetry service. Route errors log to the browser only where the component explicitly calls <code>console.error</code>; Related failures are not logged.

## 21. SEO

### Implemented detail metadata

~~~ts
{
  title: product.seo.title || product.name,
  description: product.seo.description || product.shortDescription,
  keywords: product.seo.keywords?.length ? product.seo.keywords : product.tags,
  alternates: product.seo.canonicalUrl
    ? { canonical: product.seo.canonicalUrl }
    : undefined,
  openGraph: {
    title: product.seo.title || product.name,
    description: product.seo.description || product.shortDescription,
    images: primaryImage?.url ? [primaryImage.url] : [],
  },
}
~~~

The primary image is the lowest-position Product image; the default Variant image does not affect metadata. The root title template appends “ | Harsh Hasthkala.” Metadata generation catches all exceptions and returns <code>{ title: "Product" }</code> so metadata failure does not itself prevent route recovery.

### Static route SEO

- <code>/products</code>: static title and collection description.
- <code>/search</code>: static Search title/description; search terms do not alter title/canonical.
- <code>/categories/[slug]</code>: dynamic category title/description/keywords/Open Graph image.
- Slugs are the stable, lowercase detail path and are URL-encoded at client/API boundaries.

### Not implemented

There is no Product JSON-LD (<code>Product</code>/<code>Offer</code>/<code>AggregateRating</code>), Open Graph URL/type/site name, Twitter metadata, canonical fallback based on slug, Product robots rule, sitemap code in this module, or Variant-specific SEO. The catalog title includes the brand inside a title that also inherits the root brand template, risking a duplicated title suffix.

## 22. Responsive Behavior

| Surface | Mobile | Tablet | Desktop |
| --- | --- | --- | --- |
| Header search | Mobile Header contains full-width search below logo row. | Same mobile Header until 64 rem. | Desktop Header centers search in a three-column header. |
| Catalog cards | Two columns (one in home shelves below 390 px), compact gaps. | Two/three depending shelf/grid breakpoint. | Three at <code>lg</code>, four at <code>xl</code>. |
| Filters | Button opens a full-height side <code>dialog</code>; sort sits beside it. | Same until <code>lg</code>. | Sticky 16 rem filter rail; sort above results. |
| Detail hero | Stacked gallery then Product information. | Still stacked; larger spacing/thumbnails. | Two columns; ProductInfo is sticky at top 7 rem. |
| Gallery | 4:5 main image, horizontal thumbnail strip, swipe support. | Same with larger thumbnails. | Square main image and hover scale. |
| Add action | Desktop button hidden; fixed bottom CTA includes Product name/price and safe-area padding. | Fixed CTA remains until <code>sm</code>, then desktop-style inline action. | Inline full-width Add action; no sticky bottom bar. |
| Related | Horizontal 78vw snap cards. | Two-column static grid. | Four-column grid. |
| Cart drawer | Full width up to 28 rem. | Right-side drawer. | Same. |
| Cart page/checkout | Stacked content; checkout fills viewport. | Spaced layout/modal. | Cart uses content + sticky summary; checkout becomes two-column. |

Touch targets generally use 44 px/min-height 11 utility sizing. The product route adds bottom padding on mobile so the sticky CTA does not obscure the page.

## 23. Accessibility

### Present features

- Breadcrumbs, Product/result sections, headings, articles, lists, definition lists, tables of options via fieldsets, and native form controls use semantic markup.
- Product images use backend alt text with Product/view fallbacks; decorative icons/thumbnails generally use <code>aria-hidden</code> or empty alt.
- Header search implements combobox/listbox/option roles, expanded/controls/active-descendant state, keyboard arrows, Enter, and Escape.
- Gallery thumbnails use a labelled tablist, <code>aria-selected</code>, button labels, and left/right key handlers.
- Variant choices expose <code>aria-pressed</code> and disabled unavailable values.
- Filter groups use fieldsets/legends and mobile filters use a native dialog.
- Pagination labels the navigation and current page.
- Rating has a full screen-reader label; dynamic result totals and quantity use live regions.
- Cart and checkout overlays use dialog semantics, Escape behavior, initial close-button focus, and body scroll locking. Checkout additionally uses <code>inert</code> when closed and traps Tab focus.
- Customization errors use <code>role=alert</code>; share/add feedback uses live toast announcements.
- Share's legacy copy fallback restores focus and the previous selection.

### Gaps found

1. ProductGallery visually hides inactive full images with opacity only; they remain in the accessibility tree. Its tab pattern lacks roving tab index, tabpanel relationships, and focus movement after arrow keys.
2. The cart drawer does not trap focus, mark background content inert, or restore the invoking element's focus when closed.
3. Pagination's unavailable Previous/Next controls are anchors with <code>aria-disabled</code>, not genuinely disabled elements; CSS blocks pointer events but they remain keyboard-focusable/navigable.
4. The catalog filter Search input has a legend and placeholder but no explicit label tied to the input.
5. ProductCard exposes both an overlay “View Product” link and a title link to the same destination, creating duplicate focus/screen-reader targets.
6. No explicit reduced-motion handling is present for skeleton pulses, image transitions, drawers, or other Product animations.
7. Broken images have no accessible replacement/error message.
8. Contrast is token-driven but no automated contrast assertion is present.

## 24. Security Considerations

| Area | Current boundary |
| --- | --- |
| Safe rendering | Product descriptions/tags/attributes are rendered as React text. No Product path uses <code>dangerouslySetInnerHTML</code>, so React escaping is retained. |
| Query validation | Next parsers sanitize common values; NestJS globally transforms, whitelists, forbids unknown properties, validates slugs/ObjectIds/ranges/enums, and forces active status in the repository. |
| Public projection | Product/Variant stock references and Product status are removed. Public reads cannot request inactive records through query parameters. |
| Authoritative orders | Order service reloads Product documents, checks active/available/capabilities/Variant, and computes price rather than trusting cart totals. Current identifier drift prevents that design from working end to end. |
| Client storage trust | <code>hhk-cart</code> is parsed as untrusted input and invalid entries are discarded. Storage snapshots can still be edited; the backend must remain authoritative. |
| Customization | The client enables only server-declared capabilities; the order service checks capabilities again. Image MIME/data format and 20 MiB size are checked client-side, while Firebase Security Rules govern actual upload authority. |
| Spotify URLs | Client uses a restricted HTTPS track/playlist pattern; backend DTO applies its own narrower <code>https://open.spotify.com/</code> pattern. |
| Authentication | Product routes are public. Browser Axios attaches a Firebase bearer when one exists; server-side catalog calls do not. The current 401 handler does nothing. |
| Transport/platform | Website Server enables Helmet, CORS allow-listing, compression, environment validation, and redacted unknown errors. ThrottlerModule is configured but no ThrottlerGuard is registered, so the shown 100/minute setting is not enforced. |
| Remote images | Every HTTP/HTTPS host is allowed in <code>remotePatterns</code>. Restricting this would reduce optimizer abuse and untrusted-origin exposure. |
| URL construction | Product slug and related ID path segments are encoded. Filters use URLSearchParams/Axios rather than string interpolation. |

Product URLs and canonical URLs are trusted from stored data without URL validation in the client. Product images can therefore cause requests to arbitrary configured remote hosts. Customization data and cart contents should never contain secrets because they are stored in readable browser storage.

## 25. Known Limitations

These limitations were observed directly in the audited code.

| Severity | Limitation | Impact |
| --- | --- | --- |
| Critical | Cart items prefer ten-character <code>product.productId</code>, but order DTO requires Mongo ObjectId and OrderService queries <code>_id</code>. | Normal checkout requests fail Product ID validation/lookups against the audited backend. |
| Critical | Public Variants have no <code>_id</code>; checkout emits <code>variantSku</code>, but <code>CreateOrderItemDto</code> accepts only <code>variantId</code> and forbids unknown fields. | Variant Product checkout fails validation. |
| High | Featured/New Arrival backend data is Product arrays; frontend services/shelves expect paginated objects. | Home shelves resolve as empty despite successful API responses. |
| High | <code>products/error.tsx</code> and <code>search/error.tsx</code> expect <code>reset</code>; installed Next 16 supplies <code>unstable_retry</code>. | Retry buttons receive an undefined callback. Detail error uses the correct prop. |
| Medium | FeaturedProducts links to <code>/products?featured=true</code>, but catalog parsing and backend list DTO do not support it. | “Loved most” Browse link shows the general catalog. |
| Medium | Selecting a Variant without an image after one with an image does not clear the old Variant gallery image. | Gallery and selected Variant can disagree. |
| Medium | Backend Variant price is optional; frontend ProductVariant price is required. | Static types overstate runtime guarantees, though most price consumers use a base-price fallback. |
| Medium | Public category is an ObjectId string and ProductInfo prints it directly. | Shoppers see an identifier instead of a category name on detail pages. |
| Medium | Product price filters use base pricing while cards/detail can display a Variant price. | Visible prices may fall outside a chosen range. |
| Medium | Product/Variant order integration is not covered against the real backend; browser checkout tests intercept POST orders with synthetic identifiers. | Existing tests do not detect the critical identifier mismatches. |
| Low | Category ProductFilters with <code>showCategory=false</code> still displays an empty category group and hides Search. | Category filtering UI contains a nonfunctional section and lacks in-category search. |
| Low | Products page duplicates <code>parseCatalogQuery</code>. | Query behavior can drift between catalog and category pages. |
| Low | <code>ProductCardCartButton</code>, <code>useProduct</code>, and <code>useRelatedProducts</code> have no current consumers. | Dead/latent paths increase maintenance surface; catalog has no quick-add. |
| Low | Initialization prefetch uses empty params but shelves query <code>{ limit: 8 }</code>. | Query keys differ, so the intended warm cache is missed. |
| Low | Product cache constants are unused and Axios Server Component requests do not use Next's data cache. | Cache behavior is weaker/less explicit than the constants imply. |
| Low | Pagination builds an array containing every page before filtering. | Very large result sets allocate unnecessarily. |
| Low | Category heading count uses <code>category.productCount</code>, not the filtered Product response total. | Count may not reflect active filters/descendants/current data. |
| Low | Customization selection has no count/size limit before FileReader/localStorage; data URLs expand storage use. | Large selections can hit browser quota before checkout's 20 MiB check. |
| Low | Client accepts <code>https://spotify.com/...</code>, while backend requires <code>https://open.spotify.com/...</code>. | A client-valid URL can be rejected at order submission. |
| Low | Public calls carrying an invalid bearer token are rejected, and the 401 hook is empty. | A stale signed-in session can break public Product reads that work for guests. |
| Low | No runtime Product response decoder exists. | Malformed API data can fail during server rendering or hydration. |
| Low | There are no stock counts, reservations, offline catalog cache, or retry queue. | Availability is coarse and the browsing/purchase path depends on live services. |

## 26. Developer Workflow

### Where to make changes

| Change | Primary files | Also review |
| --- | --- | --- |
| Add/alter Product field | <code>client/src/types/product.ts</code>, <code>server/modules/product/interfaces</code>, schema, public projection, response DTO | Cards, detail, cart snapshot, checkout, Dashboard producer, docs/tests |
| Add list filter/sort | Server query DTO, query interface, repository filter/sort, indexes | <code>ProductListParams</code>, catalog parser, ProductFilters, SortSelect, URL examples |
| Change detail UI | <code>ProductHero</code>, <code>ProductInfo</code>, focused child component | loading/error/not-found, metadata, responsive/mobile CTA, accessibility |
| Change Variants | ProductVariant types/schema/projection, VariantSelector | default selection, gallery, cart key/snapshot, order DTO/service |
| Change images | ProductImage contract/projection/order helper, card/gallery | Next remote patterns, metadata, cart snapshot, Firebase/customization paths |
| Add Product component | Place focused UI under <code>components/product/{Concern}</code>; export from <code>components/product/index.ts</code> when shared | Server/Client boundary and skeleton/error state |
| Change cart behavior | <code>cart-item.ts</code>, slice, selectors, storage, provider | ProductInfo, CartLineItem, checkout mapping, migration/version |
| Connect a new API | <code>services/api/endpoints.ts</code>, Product service, inferred hook/key | NestJS controller/DTO/Swagger/response shape, AbortSignal and errors |
| Change SEO | Product SEO type/persistence, detail <code>generateMetadata</code> | canonical validation, Open Graph media, JSON-LD if added |

### Contract-change sequence

1. Change and test the Website Server contract first: schema/interface, DTO validation, public projection, repository/service/controller, Swagger.
2. Update the Website Client Product type and exact service response generic.
3. Update Server Component consumers and client Query hooks/keys.
4. Review Variant, image, cart snapshot, draft migration, and checkout implications.
5. Add loading, empty, error, accessibility, and mobile behavior with the happy path.
6. If persisted cart/draft shape changes, increment/migrate the version instead of assuming fresh storage.

### Validation commands

Run from <code>website/client</code>:

~~~powershell
npm run typecheck
npm run lint
npm run build
node --test tests/checkout-regression.cjs
~~~

The browser scripts require running frontend/backend services and a disposable Chrome remote-debugging session:

~~~powershell
node tests/product-experience-browser.mjs
node tests/checkout-browser.mjs
~~~

Run from <code>website/server</code>:

~~~powershell
npm test -- --runInBand product
npm run build
~~~

Current backend Product tests cover schema shape, pricing validation, and indexes. They do not cover controller/service/repository behavior. The Website Client has no <code>test</code> package script; the Node/browser scripts must be invoked explicitly.

For local development, the client requires <code>NEXT_PUBLIC_API_URL</code> (documented as <code>http://localhost:8080</code>) and optional <code>NEXT_PUBLIC_API_TIMEOUT_MS</code>, plus Firebase public configuration for authentication/customization uploads. Never hardcode the API host or introduce a Next proxy unless the architecture changes deliberately.

## 27. End-to-End User Flow

The intended journey and actual boundaries are:

~~~mermaid
sequenceDiagram
    actor Shopper
    participant Header as Header Search
    participant Next as Next.js Routes
    participant API as NestJS Product API
    participant DB as MongoDB
    participant PDP as ProductHero/ProductInfo
    participant Redux as Redux Cart
    participant LS as localStorage
    participant Firebase as Firebase Storage
    participant Orders as NestJS Orders API

    Shopper->>Next: Open /products
    Next->>API: GET /products?page=1&limit=24&sort=newest
    API->>DB: Active public products + count
    DB-->>API: Products
    API-->>Next: Paginated envelope
    Next-->>Shopper: Product grid
    Shopper->>Header: Type search text
    Header->>API: Debounced GET /products?search=...&limit=5
    API-->>Header: Suggestions
    Shopper->>Next: Apply filters/sort or open /products/{slug}
    Next->>API: GET Product list or Product by slug
    API-->>Next: Canonical public Product
    Next-->>PDP: Hydrate ProductHero island
    PDP->>LS: Restore selected SKU/customization
    Shopper->>PDP: Select active Variant and customize
    PDP->>LS: Autosave Product draft
    Shopper->>PDP: Add to bag
    PDP->>Redux: addItem(CartItem snapshot)
    Redux->>LS: Persist hhk-cart version 1
    PDP-->>Shopper: Toast and CartDrawer
    Shopper->>Redux: Adjust quantity
    Redux->>LS: Persist updated cart
    Shopper->>Next: Open checkout modal and submit details
    opt Data-URL customization images
        Next->>Firebase: Upload each pending image
        Firebase-->>Redux: Replace source with download URL
        Redux->>LS: Persist successful URL
    end
    Next->>Orders: POST /orders with idempotency key
    Note over Next,Orders: Currently blocked by Product/Variant identifier contract mismatches
    Orders->>DB: Intended Product/Variant revalidation and authoritative pricing
    Orders-->>Next: Intended order snapshot/access token
    Next->>Redux: Clear cart after success
    Redux->>LS: Persist empty cart and clear orphaned drafts
~~~

### Journey summary

1. Catalog, category, search, Featured, or New Arrival surfaces introduce Product cards.
2. URL changes drive backend filtering, sorting, and pagination; no full-catalog filtering occurs in the browser.
3. Detail rendering shares one request between metadata and content, then hydrates only the interactive hero.
4. First active Variant and saved draft establish the initial price, SKU, and gallery.
5. Product capability flags determine which optional personalization controls appear.
6. Add to Bag creates a validated, compact snapshot and opens the shared cart UI.
7. Redux changes persist across refresh; removal of the last Product line clears its draft.
8. Checkout uploads local customization images, sends compact Product references, and expects the server to validate current Product state and price.
9. The checkout step is not currently end-to-end compatible with the audited Order DTO/service identifiers; resolving the Critical items in Known Limitations is required before treating this flow as production-complete.

---

The core architectural rule is consistent throughout the working catalog: the Website Server owns public Product truth and filtering, Server Components own crawlable discovery/detail rendering, client islands own interaction, Redux/localStorage own the guest cart, and the Orders backend must revalidate every purchase rather than trusting snapshots.
