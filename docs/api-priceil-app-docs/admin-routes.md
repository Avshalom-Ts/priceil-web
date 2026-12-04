# Admin API Routes

These routes let authorized administrators browse catalog records, manage
canonical products and their imported-product links, manage category
definitions, and update supported localized name overrides. Imported source
fields and prices are read-only; imported catalog records cannot be created or
deleted through these routes. Category definitions and canonical products have
separate create/update/delete routes. Admin routes do not change the schema.
Review the schema migration separately before enabling TypeORM synchronization.
For deployment, field policies, audit behavior, and operational constraints, see
[Admin catalog records API](./admin-database.md).
Canonical product CRUD and imported-product links are documented in
[Canonical product catalog](./canonical-catalog.md).

## Authentication and response format

Every route requires a verified Supabase admin session:

```http
Authorization: Bearer <Supabase user access token>
```

Both `admin` and `super_admin` roles can use these catalog routes. A public
`x-api-key` does not authorize an admin request.

Successful responses use the standard API envelope:

```json
{
  "success": true,
  "data": {},
  "timestamp": "2026-12-02T17:00:00.000Z"
}
```

Errors use:

```json
{
  "success": false,
  "statusCode": 404,
  "message": "Unknown catalog table",
  "timestamp": "2026-12-02T17:00:00.000Z"
}
```

Successful admin responses include `Cache-Control: no-store`. Admin requests
are limited to 120 requests per 60 seconds per IP and route, including
unauthorized attempts.

## Route summary

| Method   | Path                                                                         | Purpose                                                               |
| -------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `GET`    | `/admin`                                                                     | List protected admin routes                                           |
| `GET`    | `/admin/canonical-products?q=&page=&limit=&categoryId=`                      | Search/filter curated canonical products                              |
| `POST`   | `/admin/canonical-products`                                                  | Create a curated canonical product                                    |
| `GET`    | `/admin/canonical-products/:id`                                               | Get a canonical product                                               |
| `PATCH`  | `/admin/canonical-products/:id`                                               | Update a canonical product using its version                          |
| `DELETE` | `/admin/canonical-products/:id`                                               | Delete a canonical product and unlink its imported products           |
| `GET`    | `/admin/canonical-products/:id/links?page=&limit=`                            | List linked imported products                                         |
| `POST`   | `/admin/canonical-products/:id/links`                                         | Link selected imported products                                       |
| `DELETE` | `/admin/canonical-products/:id/links/:itemCode`                               | Unlink an imported product                                            |
| `GET`    | `/admin/database/categories`                                                 | List database-backed localized product categories                     |
| `POST`   | `/admin/database/products/category-assignments`                              | Bulk assign/clear categories on canonical products                    |
| `POST`   | `/admin/database/categories`                                                 | Create a category                                                     |
| `PATCH`  | `/admin/database/categories/:id`                                             | Update a category's translations using its revision                   |
| `DELETE` | `/admin/database/categories/:id`                                             | Delete an unassigned category using its revision                      |
| `GET`    | `/admin/database/tables`                                                     | List supported tables and field metadata                              |
| `GET`    | `/admin/database/:table?q=&page=1&limit=25&sort=updatedAt&canonicalCategoryId=&unlinked=&lang=` | Search, filter, paginate, and optionally sort records                 |
| `GET`    | `/admin/database/:table/:id?lang=`                                           | Fetch a record, computed names, revision, and references              |
| `PATCH`  | `/admin/database/:table/:id`                                                 | Update localized chain, store, or group names using a revision         |

The public `GET /` route listing intentionally omits admin routes.

---

## `GET /admin`

Returns the protected admin route listing.

**Response:**

```json
{
  "success": true,
  "data": {
    "status": "ok",
    "routes": [
      { "route": "GET /admin", "desc": "List admin routes" },
      { "route": "GET /admin/canonical-products?q=&page=&limit=&categoryId=", "desc": "Search curated canonical products and filter by category" },
      { "route": "POST /admin/canonical-products", "desc": "Create a curated canonical product" },
      { "route": "GET /admin/canonical-products/:id", "desc": "Inspect a canonical product" },
      { "route": "PATCH /admin/canonical-products/:id", "desc": "Update a canonical product using its version" },
      { "route": "DELETE /admin/canonical-products/:id", "desc": "Delete a canonical product and unlink its imported products" },
      { "route": "GET /admin/canonical-products/:id/links?page=&limit=", "desc": "List imported products linked to a canonical product" },
      { "route": "POST /admin/canonical-products/:id/links", "desc": "Link imported products to a canonical product" },
      { "route": "DELETE /admin/canonical-products/:id/links/:itemCode", "desc": "Unlink an imported product from a canonical product" },
      {
        "route": "GET /admin/database/categories",
        "desc": "List database-backed localized product categories"
      },
      {
        "route": "POST /admin/database/products/category-assignments",
        "desc": "Bulk assign or clear categories on up to 100 canonical products using versions"
      },
      {
        "route": "POST /admin/database/categories",
        "desc": "Create a product category with Hebrew, English, and Russian labels"
      },
      {
        "route": "PATCH /admin/database/categories/:id",
        "desc": "Update category labels using the current revision"
      },
      {
        "route": "DELETE /admin/database/categories/:id",
        "desc": "Delete an unassigned category using the current revision"
      },
      {
        "route": "GET /admin/database/tables",
        "desc": "List supported catalog tables and row field policies"
      },
      {
        "route": "GET /admin/database/:table?q=&page=&limit=&sort=&canonicalCategoryId=&unlinked=&lang=",
        "desc": "Search and paginate catalog records; imported products support canonical category and unlinked filtering; sort=updatedAt lists most recently updated first"
      },
      {
        "route": "GET /admin/database/:table/:id?lang=",
        "desc": "Inspect a catalog record, computed localized names and its revision"
      },
      {
        "route": "PATCH /admin/database/:table/:id",
        "desc": "Update allowed row values using its reviewed revision"
      }
    ],
    "timestamp": "2026-12-02T17:00:00.000Z"
  },
  "timestamp": "2026-12-02T17:00:00.000Z"
}
```

---

## `GET /admin/database/tables`

Returns metadata for the supported imported catalog tables: `chains`, `stores`,
`products`, `product_groups`, and `prices`. Metadata includes primary keys,
searchable fields, update/delete capability, persisted column policies, and
computed read-only fields. Localized display names can be edited for chains,
stores, and product groups. Imported products and prices are read-only; product
identity, canonical link, category, and effective name are shown as computed
metadata. `canDelete` is false for every table.

**Response data example** (one abbreviated table entry):

```json
[
  {
    "table": "prices",
    "label": "Prices",
    "primaryKey": "id",
    "searchableFields": ["itemCode"],
    "columns": [
      {
        "key": "id",
        "dbColumn": "id",
        "label": "id",
        "type": "integer",
        "nullable": false,
        "editable": false,
        "readOnlyReason": "Primary key",
        "minimum": -2147483648,
        "maximum": 2147483647
      }
    ],
    "computedFields": [],
    "canUpdate": false,
    "canDelete": false
  }
]
```

The actual response includes entries for all five tables and every scalar
column. Depending on the field, column metadata can also include `maxLength`,
`precision`, `scale`, and `reference` information. Computed fields such as
`effectiveName`, `canonicalProductId`, `categoryId`, and `categoryLabel` are
returned separately from persisted columns and are never part of the row
revision. Canonical products and their categories are managed through the
dedicated canonical-product and category routes.

---

## `GET /admin/database/categories`

Returns the current category rows from `product_categories`. The selected
stable ASCII ID is stored on canonical products; localized labels are
presentation values and are never submitted in place of an ID. The initial translations are in
[`seed-product-categories.sql`](../scripts/seed-product-categories.sql), which
an operator runs once in pgAdmin after the category schema exists. Subsequent
changes are stored in the database and are not overwritten by the seed.

**Response data example:**

```json
{
  "items": [
    {
      "id": "dairy-eggs",
      "labels": {
        "he": "מוצרי חלב וביצים",
        "en": "Dairy and eggs",
        "ru": "Молочные продукты и яйца"
      },
      "updatedAt": "2026-12-02T17:00:00.123456Z",
      "revision": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
    }
  ]
}
```

`categoryId: null` means the canonical product is uncategorized and is distinct
from the explicit `other` category. Imported products with no canonical link
also return null category fields, but are distinguished by a null
`canonicalProductId`.

### Create, update, and delete category definitions

Create a category with a stable lowercase ASCII slug and all three nonblank
labels:

```http
POST /admin/database/categories
Authorization: Bearer <Supabase user access token>
Content-Type: application/json
```

```json
{
  "id": "plant-based",
  "labels": {
    "he": "מוצרים מהצומח",
    "en": "Plant-based products",
    "ru": "Растительные продукты"
  }
}
```

`POST` and `PATCH` return `{ item, revision }`. `PATCH
/admin/database/categories/:id` accepts `{ "revision": "...", "labels": { ... } }`;
category IDs are immutable, and every translation must be provided together.
All successful category mutations are recorded in the durable admin audit
outbox.

Delete using the latest revision:

```http
DELETE /admin/database/categories/plant-based
Authorization: Bearer <Supabase user access token>
Content-Type: application/json
```

```json
{
  "revision": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
}
```

Categories assigned to products cannot be deleted. Reassign or clear those
products first; a referenced-category delete returns `409` and changes nothing.
The reserved filter value `uncategorized` cannot be used as a category ID.

---

## `POST /admin/database/products/category-assignments`

Assign or clear a category on up to 100 canonical products. Each entry supplies
the canonical product UUID and current `version`. Imported barcode products
cannot own categories; linking is a separate operation.

```http
POST /admin/database/products/category-assignments
Authorization: Bearer <Supabase user access token>
Content-Type: application/json
```

```json
{
  "categoryId": "dairy-eggs",
  "products": [
    {
      "canonicalProductId": "5b45dd0d-74c3-46f8-aa56-e270cc8078a4",
      "version": 1
    },
    {
      "canonicalProductId": "c136a884-2756-48fc-9713-2b9f1d05bf3a",
      "version": 4
    }
  ]
}
```

Set `categoryId` to `null` to clear the category. The request rejects an
unknown category, an empty or over-100 list, duplicate canonical IDs, and
malformed IDs or versions. Changes increment each canonical product's version
and are audited in the same transaction. A database or audit failure rolls
back the batch; stale or missing products are returned as partial failures.

**Response:**

```json
{
  "success": true,
  "data": {
    "summary": {
      "requested": 2,
      "updated": 1,
      "unchanged": 0,
      "failed": 1
    },
    "results": [
      {
        "canonicalProductId": "5b45dd0d-74c3-46f8-aa56-e270cc8078a4",
        "status": "updated"
      },
      {
        "canonicalProductId": "c136a884-2756-48fc-9713-2b9f1d05bf3a",
        "status": "conflict",
        "message": "Canonical product changed; refresh the results"
      }
    ]
  },
  "timestamp": "2026-12-02T17:00:00.000Z"
}
```

Statuses are `updated`, `unchanged`, `conflict`, or `not_found`. The UI should
deselect `updated` and `unchanged` products, keep failed products selected,
and show their messages so they can be refreshed or retried.

---

## `GET /admin/database/:table`

Returns a page of records ordered by primary key ascending by default.
Set `sort=updatedAt` to place the most recently updated rows first; equal
timestamps are ordered by primary key ascending for stable pagination.

**Query parameters:**

| Parameter    |               Default | Description                                                                             |
| ------------ | --------------------: | --------------------------------------------------------------------------------------- |
| `q`          |                 empty | Literal, case-insensitive substring search across source names and curated translations |
| `page`       |                   `1` | 1-based page number                                                                     |
| `limit`      |                  `25` | Page size: `25`, `50`, `75`, or `100`                                                   |
| `sort`       | primary key ascending | Set to `updatedAt` for `updated_at DESC`, then primary key ascending                    |
| `canonicalCategoryId` | absent | Imported products only: category of the linked canonical product, or `uncategorized` for linked products with no category |
| `unlinked`   |                absent | Products only: `true` finds imported products without a canonical product link          |
| `lang`       |                  `he` | Computed localized names: `he`, `en`, or `ru`                                           |

Only these query parameters are accepted; `updatedAt` is the only supported
sort value. Search is limited to 200 characters.
Numeric primary IDs (and `prices.storeId`) also support exact matches.
Search checks source names and each curated canonical translation separately.
The canonical category filter is valid only for imported `products` and
combines with text search using AND. `canonicalCategoryId=uncategorized` finds
linked canonical products whose category is null. It does not find unlinked
products; use `unlinked=true`. The obsolete `categoryId` filter is rejected.
Imported product list items include a `revision` for safe linking. Other table
list items do not include a revision; fetch their detail before editing.

`lang` selects computed localized names and category labels without changing
persisted data or revisions. Product list/detail data shows source fields plus
computed canonical association, category, and effective name. Those computed
fields are excluded from revisions.

**Example:**

```http
GET /admin/database/prices?q=7290000123456&page=1&limit=25&sort=updatedAt
Authorization: Bearer <Supabase user access token>
```

**Response:**

```json
{
  "success": true,
  "data": {
    "items": [
      {
        "id": 123,
        "storeId": 12,
        "itemCode": "7290000123456",
        "price": "5.90",
        "unitOfMeasurePrice": null,
        "allowDiscount": true,
        "itemStatus": 1,
        "priceUpdateDate": "2026-03-20T00:00:00.000000Z",
        "updatedAt": "2026-12-02T17:00:00.123456Z"
      }
    ],
    "total": 1,
    "page": 1,
    "limit": 25,
    "totalPages": 1
  },
  "timestamp": "2026-12-02T17:00:00.000Z"
}
```

Decimal values are strings to preserve precision. String IDs and barcodes stay
strings, nullable values remain `null`, and timestamps are UTC ISO strings with
microseconds. Every catalog row has a server-managed `updatedAt` timestamp.
`stores.lastUpdateDate` and `prices.priceUpdateDate`, when present, are separate
source-data dates. `updatedAt` also appears in detail and PATCH response items;
route listings and metadata do not contain a catalog row.
Out-of-range pages return an empty `items` array.

---

## `GET /admin/database/:table/:id`

Returns a single record, its current revision, its references, and computed
localized values (`effectiveName`, `effectiveSubchainName`, `categoryLabel`
where applicable). The persisted source names and all three translation fields
remain separate in the `item`; computed values are not part of the revision.
The `id` path value is the table's primary key; URL-encode it when necessary.

**Example:**

```http
GET /admin/database/products/7290000123456?lang=en
Authorization: Bearer <Supabase user access token>
```

**Response:**

```json
{
  "success": true,
  "data": {
    "item": {
      "itemCode": "7290000123456",
      "itemName": "חלב 3 אחוז",
      "canonicalProductId": "5b45dd0d-74c3-46f8-aa56-e270cc8078a4",
      "categoryId": "dairy-eggs",
      "updatedAt": "2026-12-02T17:00:00.123456Z",
      "effectiveName": "Tnuva Milk 3%",
      "categoryLabel": "Dairy and eggs"
    },
    "revision": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    "references": [
      {
        "field": "groupId",
        "table": "product_groups",
        "key": "id",
        "value": 42
      }
    ]
  },
  "timestamp": "2026-12-02T17:00:00.000Z"
}
```

The example revision is illustrative. Use the actual revision returned by the
API for the next mutation.

---

## `PATCH /admin/database/:table/:id`

Updates localized display names only on chains, stores, and product groups.
Imported products and prices are read-only; product names and categories are
managed through canonical product CRUD and linking routes. Fetch the record
first and send its current revision with changes. Supply all three nonblank
translations together, or set all three to `null` to fall back to the latest
imported source name.

**Request:**

```http
PATCH /admin/database/product_groups/42
Authorization: Bearer <Supabase user access token>
Content-Type: application/json
```

```json
{
  "revision": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  "changes": {
    "displayNameHe": "חלב תנובה 3%",
    "displayNameEn": "Tnuva Milk 3%",
    "displayNameRu": "Молоко Тнува 3%"
  }
}
```

**Response:** returns the updated record, its new revision, and references in
the same shape as `GET /admin/database/:table/:id`. Server-managed values such as
`updatedAt` may change as part of the update.

**Response example:**

```json
{
  "success": true,
  "data": {
    "item": {
      "id": 42,
      "name": "Milk",
      "displayNameHe": "חלב תנובה 3%",
      "displayNameEn": "Tnuva Milk 3%",
      "displayNameRu": "Молоко Тнува",
      "updatedAt": "2026-12-02T17:05:00.000000Z",
      "effectiveName": "Tnuva Milk 3%"
    },
    "revision": "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789",
    "references": [
      {
        "field": "groupId",
        "table": "product_groups",
        "key": "id",
        "value": 42
      }
    ]
  },
  "timestamp": "2026-12-02T17:05:00.000Z"
}
```

Unknown, read-only, empty, or invalid changes return `400`; PATCH for imported
products or prices returns `405`. The response may include `fieldErrors`, for
example:

```json
{
  "success": false,
  "statusCode": 400,
  "message": "Invalid row changes",
  "fieldErrors": {
    "displayNameEn": "Provide all three translations together"
  },
  "timestamp": "2026-12-02T17:00:00.000Z"
}
```

If the record changed since it was fetched, the API returns `409`; fetch it
again and have the administrator review the changes before retrying.
PATCH also returns `409` without changes when the product has an unsupported
persisted category. Reconcile the category definition or data before retrying.
Revision values in the examples are placeholders; send the actual revision
returned by the detail route.

---

There is no catalog-row create or delete endpoint. PATCH on prices returns
`405`; source fields, identifiers, relationships, quantities, and prices are
read-only. Category definitions are managed through the separate endpoints
above; generic catalog table metadata still reports `canDelete: false`.

---

## Common errors

| Status | Meaning                                                                                                                                                                     |
| -----: | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|  `400` | Malformed ID, query, pagination, request body, or field value                                                                                                               |
|  `401` | Missing or invalid admin session                                                                                                                                            |
|  `403` | Valid session without an admin role                                                                                                                                         |
|  `404` | Unknown table or record                                                                                                                                                     |
|  `409` | Stale revision, category still assigned to canonical products, unique/foreign-key conflict, or concurrent database activity |
|  `503` | Admin identity or catalog database/schema unavailable                                                                                                                       |

Error responses use the standard error envelope. Field validation errors may
include a `fieldErrors` object. Internal SQL and credentials are not returned.
