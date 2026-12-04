# Instructions for the `priceil.dev` UI Agent FROM the agent in the API APP repo

Implement the catalog improvements in the separate `priceil.dev` application.
This app must use both the regular public API and the protected admin API.
Implement in the UI app repository only; do not change this API repository or
write directly to its database.

**Canonical catalog update:** Implement the canonical-product workflows in
[`canonical-catalog.md`](../canonical-catalog.md). Direct category assignments
and display-name overrides on imported products are legacy behavior, not the
target model for the new workspace. Keep existing barcode-based flows working.

The API behavior is summarized below and documented in
[`routes.md`](../routes.md), [`responses.md`](../responses.md),
[`admin-routes.md`](../admin-routes.md), and
[`admin-database.md`](../admin-database.md).

## Before changing code

1. Inspect the UI app's existing public catalog pages, admin pages, navigation,
   API client/proxy, authentication flow, localization, forms, styling, and
   test conventions.
2. Reuse existing patterns. Use the existing authenticated API client/proxy;
   do not hardcode API hosts or expose/store access tokens in page code.
3. Keep the API paths and request shapes below. Do not create a second API,
   access PostgreSQL directly, or change the API backend as part of this task.
4. Do not create, edit, or run tests yet; implement the UI so I can review it
   first. Avoid unrelated UI behavior changes.

## Regular API features

### Language and names

For the new curated shopping flow, search `GET /canonical-products` and keep
the returned canonical UUID as the selected product identity. Supply `storeId`
to the search route or use
`GET /canonical-products/:id/prices/:storeId` to resolve its price for a store.
Use `POST /canonical-basket/total` and `POST /canonical-basket/compare` with
canonical IDs. Compare returns paginated store results; use its `items`,
`total`, `page`, and `limit` fields. Preserve existing barcode-based lists and routes separately.
Display `no_price` and `ambiguous` distinctly; a price does not guarantee
physical stock. Do not treat an incomplete basket's `knownTotal` as its total.

The API supports `lang=he|en|ru` on name-bearing public routes and defaults to
Hebrew (`he`). Pass the user's selected language to all relevant requests,
including basket POST URLs. Existing response name fields contain the curated
translation for that language when available; otherwise, the API falls back to
the untouched imported source name. Do not translate names in the client or
assume every imported name has approved translations.

Relevant routes include:

- `GET /products?q=&page=&limit=&lang=`
- `GET /products/search?q=&storeId=&page=&limit=&lang=`
- `GET /products/:storeId/like?q=&page=&limit=&lang=`
- `GET /products/:barcode?lang=`
- `GET /products/:barcode/prices?lang=`
- `GET /products/:barcode/prices/:storeId?lang=`
- `GET /products/groups?q=&page=&limit=&lang=`
- `GET /products/groups/:id?lang=`
- `GET /products/groups/:id/prices/:storeId?lang=`
- `GET /stores/chains?lang=`
- `GET /stores?city=&chain=&page=&limit=&lang=`
- `GET /stores/:id?lang=`
- `POST /basket/compare?lang=`
- `POST /basket/total?lang=`

The API searches each curated language separately, plus the source name, and
does not combine words from different languages. Send the user's query to the
existing search route; do not add client-side translation or name
normalization.

### Product categories

Product-bearing public responses include `categoryId` and localized
`categoryLabel` from the linked canonical product. Both are `null` when the
imported product is unlinked or its canonical product is uncategorized. Show
the localized `categoryLabel` where relevant; do not treat an unassigned
product as the explicit `other` category. Product groups themselves have no
category, but nested or selected product objects can have one.

There is currently **no public category-list or category-filter endpoint**.
Do not call protected admin endpoints from public pages, hardcode a category
list, or invent an unsupported query parameter. If a public category browser
or category filter requires the full taxonomy, report that it needs a separate
public API endpoint; do not implement a workaround in this task.

## Admin API features

### Authentication and permissions

Every admin route requires the existing verified Supabase admin session.
Use the app's current admin session and API proxy. Both `admin` and
`super_admin` can use these catalog routes. A public `x-api-key` is not admin
authorization.

### Manage imported catalog records

Imported products and prices are read-only. Canonical products own curated
Hebrew, English, and Russian names and optional categories; imported products
show their source fields plus computed canonical name/category when linked.
Generic localized name edits remain available for product groups, chains, and
stores. Stores also have a translated subchain display name scoped to that
store row. Require all three nonblank translations together (or all three
`null` to clear an existing generic name override).

Use the existing routes:

- `GET /admin/database/tables` for supported-table and editable-field metadata.
- `GET /admin/database/:table?q=&page=&limit=&sort=&canonicalCategoryId=&unlinked=&lang=`
  to browse/search rows. `canonicalCategoryId` filters imported products by
  their linked canonical product's category; `uncategorized` means a linked
  canonical product with no category. Use `unlinked=true` for products without
  a canonical link. The obsolete `categoryId` parameter is rejected.
- `GET /admin/database/:table/:id?lang=` to load the latest row and revision
  before editing.
- `PATCH /admin/database/:table/:id` to save supported chain, store, or group
  name overrides using the revision and `changes` object.

The PATCH body shape is:

```json
{
  "revision": "64-character-revision-from-detail",
  "changes": {
    "displayNameHe": "חלב תנובה 3%",
    "displayNameEn": "Tnuva Milk 3%",
    "displayNameRu": "Молоко Тнува 3%"
  }
}
```

Do not make imported source fields, IDs, relationships, prices, quantities, or
timestamps editable. On revision conflict (`409`), reload and let the admin
review; never silently overwrite concurrent changes.

### Manage category definitions

Use these protected routes:

- `GET /admin/database/categories`
- `POST /admin/database/categories`
- `PATCH /admin/database/categories/:id`
- `DELETE /admin/database/categories/:id`

The category list is returned under `data.items`. Each item has `id`, localized
`labels` (`he`, `en`, `ru`), `updatedAt`, and `revision`. Always load category
options from the API; do not hardcode the seed taxonomy.

Create request:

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

Generate a suggested stable ID from the English label, show it before saving,
and allow adjustment only during creation. The accepted format is lowercase
ASCII letters/digits separated by single hyphens, at most 64 characters, and
not the reserved value `uncategorized`. Do not use camelCase, underscores,
spaces, localized characters, or labels as IDs. Explain that IDs cannot be
changed after creation. If the English label changes, update the suggestion
until the admin manually edits it. Detect collisions and let the admin adjust
the suggestion; do not silently change the submitted ID.

All three translations are required together, nonblank, and at most 255
characters. Do not auto-translate or invent translations.

For updates, send the latest revision and all three labels:

```json
{
  "revision": "64-character-current-revision",
  "labels": {
    "he": "מוצרי חלב וביצים",
    "en": "Dairy and eggs",
    "ru": "Молочные продукты и яйца"
  }
}
```

For deletion, confirm the action and send `{ "revision": "..." }` in the
DELETE body. A category assigned to a canonical product cannot be deleted; the API returns
`409`. Explain that canonical products must be reassigned or made uncategorized. Do not
show success or remove the category from the UI when the API rejects deletion.

The initial taxonomy is seeded separately by an operator through pgAdmin. Do
not add a seed action to the UI.

### Create canonical products and link imported products

Use `GET/POST /admin/canonical-products` and
`GET/PATCH/DELETE /admin/canonical-products/:id`. Create and edit reviewed
Hebrew, English, and Russian names and optionally choose a database-backed
category. Send
the current `version` when editing or deleting. Deleting a canonical product
unlinks imported products; it never deletes them or their prices.

Build a linking workspace with two panes:

- The right pane searches and selects one canonical product from
  `GET /admin/canonical-products`. Show its category for context.
- The imported-product pane searches products through
  `GET /admin/database/products?q=&page=&limit=100&sort=updatedAt&lang=`.
  Add a toggle that adds `unlinked=true` to show only products not linked to
  a canonical product. Omit it when the toggle is off.

The admin product-list endpoint supports pages of 25, 50, 75, or 100 rows.
`sort=updatedAt` places recently updated products first. Each product list item
includes its current `revision`; send that revision with the selected `itemCode`
to prevent linking a row that changed since it was displayed.

Let the admin select products on the current page only, up to 100. Clear the
selection when the query, page, or unlinked filter changes. Place a Save
button below both panes. It links the selected products to the selected
canonical product using:

```http
POST /admin/canonical-products/:id/links
```

```json
{
  "version": 1,
  "products": [
    {
      "itemCode": "7290000123456",
      "revision": "64-character-revision-from-the-product-list"
    }
  ]
}
```

The API processes up to 100 products and returns an outcome for each:
`linked`, `unchanged`, `conflict`, `not_found`, or `already_linked`. This
operation allows partial success. Retain the returned canonical `version` for
the next change; links and unlinks increment it when they change associations.
Deselect `linked` and `unchanged` products; keep failed products selected and
explain their outcome status. If every selected product was
linked or unchanged, clear the product search input as well. If some failed,
keep the search query so the admin can review and retry those rows. Database or
audit failures reject the request; do not report those as partial success.

Provide a paginated view of existing links with
`GET /admin/canonical-products/:id/links?page=&limit=` and an explicit unlink
action. Before unlinking, fetch the current canonical version and the
imported product's revision from `GET /admin/database/products/:itemCode`;
send both in the DELETE body to
`/admin/canonical-products/:id/links/:itemCode`. Retain the returned version.
To reassign an imported product, explicitly unlink it first, then link it to
the new canonical product. Never silently move a link or delete imported data.

## UI behavior and acceptance criteria

- The public product and shopping flows use the selected language consistently
  and display localized product names and category labels from API responses.
- Admin users can create, edit, and delete canonical products with translated
  names and a category, while preserving imported source fields.
- Admins can list, create, edit, and delete categories using the protected
  routes and current revisions.
- The category ID is suggested, validated, collision-aware, editable only
  before creation, and clearly marked immutable after creation.
- The linking workspace has a searchable canonical product pane, searchable
  imported-product pane, unlinked-only toggle, recently-updated sort, current-page
  multi-selection, and partial-result handling.
- Loading, empty, network, authorization, validation, duplicate-ID,
  revision-conflict, and referenced-category errors are explicit. Preserve
  entered form data on failure. Show success only after API confirmation.
- Follow `priceil.dev` UI conventions and do not implement a public category
  list/filter until the API provides a public endpoint for it.
- Do not create, edit, or run tests until I review the implementation.

### MY DESIRE IN MY OWN WORDS - Agents not alow to edit/alter the section below

#### My desire flow of linking canonical products to categories and products to canonical products

##### Page 1 - Categories VS Canonical products (Categories named by me)

The page will have two section dividing the page in the right side will be a search input that show result only from categories route, after searching and selecting one category. the second half on the page will also have search input that show results from canonical products, in the result of the products i will be able to select multiple entities/results. Blow both section will be a save button that by pressing on it will save all the selected products to that selected category. after a successfully saving, deselect the products was selected and clear the search input for products to continue with the next search for that category. Multi products can be saved to one canonical products. At the top of that page above will be a section to create new category and selected category will show its details in it ready to update if needed.

##### Page 2 - Canonical Products VS products ( Imported ) (Canonical Products named by me)

This page will have similar behavior like page 1 but between "Canonical Products" and "products" imported data.
