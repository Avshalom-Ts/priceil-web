# Instructions for the `priceil.dev` UI Agent FROM the agent in the API APP repo

Implement the catalog improvements in the separate `priceil.dev` application.
This app must use both the regular public API and the protected admin API.
Implement in the UI app repository only; do not change this API repository or
write directly to its database.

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
`categoryLabel`. Both are `null` when the product has no category. Show the
localized `categoryLabel` where relevant; do not treat an unassigned product
as the explicit `other` category. Product groups themselves have no category,
but nested or selected product objects can have one.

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

### Manage catalog display-name translations

Keep imported source values read-only. The admin can curate Hebrew, English,
and Russian display names for products, product groups, chains, and stores.
Stores also have a translated subchain display name scoped to that store row.
Require all three nonblank translations together (or all three `null` only
where the API's existing editor supports clearing an override).

Use the existing routes:

- `GET /admin/database/tables` for supported-table and editable-field metadata.
- `GET /admin/database/:table?q=&page=&limit=&sort=&categoryId=&lang=` to
  browse/search rows; `categoryId` filters products only.
- `GET /admin/database/:table/:id?lang=` to load the latest row and revision
  before editing.
- `PATCH /admin/database/:table/:id` to save supported fields using the
  revision and `changes` object.

The PATCH body shape is:

```json
{
  "revision": "64-character-revision-from-detail",
  "changes": {
    "displayNameHe": "חלב תנובה 3%",
    "displayNameEn": "Tnuva Milk 3%",
    "displayNameRu": "Молоко Тнува 3%",
    "categoryId": "dairy-eggs"
  }
}
```

Do not make source fields, IDs, relationships, prices, quantities, or timestamps
editable. Prices are read-only; catalog records cannot be created or deleted.
On revision conflict (`409`), reload and let the admin review; never
silently overwrite concurrent changes.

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
DELETE body. A category assigned to products cannot be deleted; the API returns
`409`. Explain that products must be reassigned or made uncategorized. Do not
show success or remove the category from the UI when the API rejects deletion.

The initial taxonomy is seeded separately by an operator through pgAdmin. Do
not add a seed action to the UI.

### Bulk assign products to a category

Build a category-assignment workspace with two panes:

- The right pane searches and selects one category from
  `GET /admin/database/categories`. The list is small enough to filter in the
  UI; do not hardcode the category list.
- The product pane searches products through
  `GET /admin/database/products?q=&page=&limit=100&sort=updatedAt&lang=`.
  Add a toggle that adds `categoryId=uncategorized` to show only products not
  assigned to any category. When the toggle is off, omit that parameter.

The admin product-list endpoint supports pages of 25, 50, 75, or 100 rows.
`sort=updatedAt` places recently updated products first. Each product list item
includes its current `revision`; send that revision with the selected `itemCode`
to prevent assigning a row that changed since it was displayed.

Let the admin select products on the current page only, up to 100. Clear the
selection when the query, page, or uncategorized filter changes. Place a Save
button below both panes. It assigns all selected products to the one selected
category using:

```http
POST /admin/database/products/category-assignments
```

```json
{
  "categoryId": "dairy-eggs",
  "products": [
    {
      "itemCode": "7290000123456",
      "revision": "64-character-revision-from-the-product-list"
    }
  ]
}
```

The API processes up to 100 products and returns an outcome for each:
`updated`, `unchanged`, `conflict`, or `not_found`. This operation allows
partial success. Deselect `updated` and `unchanged` products; keep failed
products selected and show their messages. If every selected product was
updated or unchanged, clear the product search input as well. If some failed,
keep the search query so the admin can review and retry those rows. Database or
audit failures reject the request; do not report those as partial success.

## UI behavior and acceptance criteria

- The public product and shopping flows use the selected language consistently
  and display localized product names and category labels from API responses.
- Admin users can edit supported display-name translations and product
  `categoryId` while preserving source-field read-only rules.
- Admins can list, create, edit, and delete categories using the protected
  routes and current revisions.
- The category ID is suggested, validated, collision-aware, editable only
  before creation, and clearly marked immutable after creation.
- The assignment workspace has a searchable category pane, searchable product
  pane, uncategorized-only toggle, recently-updated sort, current-page
  multi-selection, and partial-result handling.
- Loading, empty, network, authorization, validation, duplicate-ID,
  revision-conflict, and referenced-category errors are explicit. Preserve
  entered form data on failure. Show success only after API confirmation.
- Follow `priceil.dev` UI conventions and do not implement a public category
  list/filter until the API provides a public endpoint for it.
- Do not create, edit, or run tests until I review the implementation.

### MY DESIRE IN MY OWN WORDS - Agents not allown to edit/alter the section below

My desire fllow of linking products to categories: i will have a page in the ui app as admin, the page will have two section devining the page in the right side will be a search input that show result only from categories route, after searching and selecting one category. the second half on the page will also have search input that show results from products, in the result of the products i will be able to select multiple entities/results. blow both section will be a save button that by pressing on it will save all the slected products to that selected category. after successfull saving the will deselect the products was selected and cleare the search input for products to continue with the next search for that category. so for this functionality i will need some mechanizem to sort for all product from the search result and the option to get the result only for thoes dont linked to category yet with toggle button next to that search input