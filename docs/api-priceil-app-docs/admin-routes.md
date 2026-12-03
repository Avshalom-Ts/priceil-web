# Admin API Routes

These routes let authorized administrators browse, update, and delete records in
the catalog tables. They manage row data only; they do not create or alter tables
or schema. For deployment, field policies, audit behavior, and operational
constraints, see [Admin catalog records API](./admin-database.md).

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

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/admin` | List protected admin routes |
| `GET` | `/admin/database/tables` | List supported tables and field metadata |
| `GET` | `/admin/database/:table?q=&page=1&limit=25&sort=updatedAt` | Search, paginate, and optionally sort by most recently updated |
| `GET` | `/admin/database/:table/:id` | Fetch a record, revision, and references |
| `PATCH` | `/admin/database/:table/:id` | Update allowed fields using a revision |
| `DELETE` | `/admin/database/:table/:id` | Delete an unreferenced record using a revision |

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
      {
        "route": "GET /admin/database/tables",
        "desc": "List supported catalog tables and row field policies"
      },
      {
        "route": "GET /admin/database/:table?q=&page=&limit=&sort=",
        "desc": "Search and paginate catalog records; sort=updatedAt lists most recently updated first"
      },
      {
        "route": "GET /admin/database/:table/:id",
        "desc": "Inspect a catalog record and its revision"
      },
      {
        "route": "PATCH /admin/database/:table/:id",
        "desc": "Update allowed row values using its reviewed revision"
      },
      {
        "route": "DELETE /admin/database/:table/:id",
        "desc": "Delete an unreferenced record using its reviewed revision"
      }
    ],
    "timestamp": "2026-12-02T17:00:00.000Z"
  },
  "timestamp": "2026-12-02T17:00:00.000Z"
}
```

---

## `GET /admin/database/tables`

Returns metadata for the supported catalog tables: `chains`, `stores`,
`products`, `product_groups`, and `prices`. Metadata includes primary keys,
searchable fields, update/delete capability, and ordered column policies.
Column metadata describes the existing schema; it cannot be edited through this
route.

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
    "canUpdate": true,
    "canDelete": true
  }
]
```

The actual response includes entries for all five tables and every scalar
column. Depending on the field, column metadata can also include `maxLength`,
`precision`, `scale`, and `reference` information.

---

## `GET /admin/database/:table`

Returns a page of records ordered by primary key ascending by default.
Set `sort=updatedAt` to place the most recently updated rows first; equal
timestamps are ordered by primary key ascending for stable pagination.

**Query parameters:**

| Parameter | Default | Description |
|---|---:|---|
| `q` | empty | Literal, case-insensitive substring search across the table's advertised text fields |
| `page` | `1` | 1-based page number |
| `limit` | `25` | Page size: `25`, `50`, `75`, or `100` |
| `sort` | primary key ascending | Set to `updatedAt` for `updated_at DESC`, then primary key ascending |

Only these query parameters are accepted; `updatedAt` is the only supported
sort value. Search is limited to 200 characters.
Numeric primary IDs (and `prices.storeId`) also support exact matches.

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
route listings, metadata, and DELETE responses do not contain a catalog row.
Out-of-range pages return an empty `items` array.

---

## `GET /admin/database/:table/:id`

Returns a single record, its current revision, and its foreign-key references.
The `id` path value is the table's primary key; URL-encode it when necessary.

**Example:**

```http
GET /admin/database/prices/123
Authorization: Bearer <Supabase user access token>
```

**Response:**

```json
{
  "success": true,
  "data": {
    "item": {
      "id": 123,
      "storeId": 12,
      "itemCode": "7290000123456",
      "price": "5.90",
      "unitOfMeasurePrice": null,
      "allowDiscount": true,
      "itemStatus": 1,
      "priceUpdateDate": "2026-03-20T00:00:00.000000Z",
      "updatedAt": "2026-12-02T17:00:00.123456Z"
    },
    "revision": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    "references": [
      {
        "field": "storeId",
        "table": "stores",
        "key": "id",
        "value": 12
      },
      {
        "field": "itemCode",
        "table": "products",
        "key": "itemCode",
        "value": "7290000123456"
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

Updates only explicitly editable fields. Fetch the record first and send its
current revision with the changed values.

**Request:**

```http
PATCH /admin/database/prices/123
Authorization: Bearer <Supabase user access token>
Content-Type: application/json
```

```json
{
  "revision": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  "changes": {
    "price": "6.10",
    "allowDiscount": false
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
      "id": 123,
      "storeId": 12,
      "itemCode": "7290000123456",
      "price": "6.10",
      "unitOfMeasurePrice": null,
      "allowDiscount": false,
      "itemStatus": 1,
      "priceUpdateDate": "2026-03-20T00:00:00.000000Z",
      "updatedAt": "2026-12-02T17:05:00.000000Z"
    },
    "revision": "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789",
    "references": [
      {
        "field": "storeId",
        "table": "stores",
        "key": "id",
        "value": 12
      },
      {
        "field": "itemCode",
        "table": "products",
        "key": "itemCode",
        "value": "7290000123456"
      }
    ]
  },
  "timestamp": "2026-12-02T17:05:00.000Z"
}
```

Text, integer, decimal, boolean, and nullable fields must use the types and
constraints described by `GET /admin/database/tables`. Decimal inputs must be
exact strings without exponent notation. Unknown, read-only, empty, or invalid
changes return `400`; the response may include `fieldErrors`, for example:

```json
{
  "success": false,
  "statusCode": 400,
  "message": "Invalid row changes",
  "fieldErrors": {
    "price": "Must be an exact decimal string"
  },
  "timestamp": "2026-12-02T17:00:00.000Z"
}
```

If the record changed since it was fetched, the API returns `409`; fetch it
again and have the administrator review the changes before retrying.
Revision values in the examples are placeholders; send the actual revision
returned by the detail route.

---

## `DELETE /admin/database/:table/:id`

Deletes a record only if its revision is current and it has no dependent
records. The request requires a JSON body containing the revision from the detail
route.

**Request:**

```http
DELETE /admin/database/prices/123
Authorization: Bearer <Supabase user access token>
Content-Type: application/json
```

```json
{
  "revision": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
}
```

**Response:**

```json
{
  "success": true,
  "data": {
    "deleted": true,
    "id": 123
  },
  "timestamp": "2026-12-02T17:00:00.000Z"
}
```

Referenced records cannot be deleted; no cascading deletes or automatic
unlinking are performed. A stale revision or dependent record returns `409`.

---

## Common errors

| Status | Meaning |
|---:|---|
| `400` | Malformed ID, query, pagination, request body, or field value |
| `401` | Missing or invalid admin session |
| `403` | Valid session without an admin role |
| `404` | Unknown table or record |
| `409` | Stale revision, unique/foreign-key conflict, dependent record, or concurrent database activity |
| `503` | Admin identity or catalog database/schema unavailable |

Error responses use the standard error envelope. Field validation errors may
include a `fieldErrors` object. Internal SQL and credentials are not returned.
