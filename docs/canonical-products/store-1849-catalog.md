# Store 1849 Product Draft

Generated: 2026-12-05  
Source: read-only PostgreSQL MCP query

## Selected store

- Chain: סיטי מרקט (`7290000000003`)
- Store: סיטי מרקט פרימיום, Rothschild 57, Rishon LeZion
- Store database ID: `1849`
- Selection: highest count among 2,009 store records in the store coverage
  query. The `stores` table has no active/inactive column, so the ranking may
  include old or unavailable locations.

## Export

The accompanying [product draft CSV](./canonical-products-draft.csv) contains
one product name per distinct item code linked to this store through `prices`;
item codes were omitted from the export as requested. Products without a
usable name are excluded from this names-only file.

- Total distinct item codes considered: **34,140**
- Product names exported: **33,437**
- Products without a usable name, omitted from the file: **703**
- Item codes without a corresponding product row: **0**
- Item codes with conflicting nonblank product names: **0**

CSV column:

1. `product_name` — original imported name

The export uses UTF-8 with a BOM for spreadsheet compatibility. Names are
source data only; they have not been translated, curated, categorized, or
converted into canonical products. Duplicate names are retained when they
belong to distinct source items.

## Query

The export was produced with a read-only query, grouped by `item_code` so each
store product appears once:

```sql
SELECT p.item_code, MAX(p.item_name) AS source_product_name
FROM public.products p
WHERE EXISTS (
  SELECT 1
  FROM public.prices pr
  WHERE pr.store_id = 1849
    AND pr.item_code = p.item_code
)
GROUP BY p.item_code
ORDER BY p.item_code;
```

The connected role had `SELECT` permission and no `INSERT`, `UPDATE`, or
`DELETE` permission on the relevant `stores`, `products`, and `prices` tables.
No database records were changed.

## Review notes

- The export is a first draft, not an assertion that all Israeli stores carry
  identical products.
- Rows were deduplicated by the source store's item code, but that code is not
  included in the exported CSV.
- Items without a usable source name are not represented in the names-only
  CSV; there were 703 such items in the source store.
- Review and curate this list before creating canonical products or assigning
  categories. Do not write reviewed data using the read-only MCP connection.
