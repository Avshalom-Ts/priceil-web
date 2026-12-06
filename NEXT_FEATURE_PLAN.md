# Canonical Product Draft List — Plan

Status: planning only. No database queries, generated product files, or
canonical-catalog writes have been performed.

## Goal

Create a reviewable draft of canonical product candidates from one or two
stores, avoiding manual entry for every imported product. Use the configured
read-only PostgreSQL MCP connection to compare store catalog coverage, choose
the best source store (and optionally a second comparison store), and export
source names with enough identity and provenance for efficient human review.

The assumption that stores carry the same products is a hypothesis to measure,
not a rule for merging products. The draft is not an import: do not create
canonical products, categories, links, or translations automatically.

## Scope and safety

- Use PostgreSQL MCP for read-only `SELECT` queries only. Do not execute SQL
  mutations, API mutations, or UI actions that change data.
- First inspect the connected database/schema and actual store/product
  relationships. Do not guess table names or columns from frontend docs.
- Do not read or expose credentials from local environment files or include
  connection details in the draft.
- Preserve source names as-is. Do not translate names, assign categories, or
  merge products solely because their names look similar.
- Keep imported records unchanged. All matching, cleanup, and canonical
  product decisions remain subject to user review.

## Workflow

1. **Verify the data source and schema.** Confirm the active database and
   inspect relevant schema metadata. Identify the store table, imported
   product table, store relationship, active-store indicator if any, stable
   product identity (barcode/item code), and source-name fields. Confirm the
   connected role is read-only before retrieving catalog data.
2. **Rank stores.** Query all stores and compare raw rows with distinct
   eligible product identities that have usable names. Report store ID/name,
   active status if available, row count, distinct identities, missing
   identity/name counts, and likely duplicates where supported by the schema.
   Rank by distinct eligible identities, not raw row volume.
3. **Choose source store(s).** Recommend the store with the largest eligible
   catalog as the primary source. Compare it with the next-best store and
   report overlap plus additional unique identities. Include a second store
   only when it adds useful coverage or a meaningful name comparison, and
   explain the choice before fetching the full list.
4. **Fetch candidate names.** Read all eligible products from the selected
   store(s), using bounded or paginated reads where appropriate. Preserve
   source identity and store provenance. Match across stores only using an
   identity verified from the schema; retain differing source names and
   unmatched items as review cases instead of silently choosing or merging.
5. **Create the review file.** Proposed path:
   `docs/canonical-products/canonical-products-draft.csv`. Include source item identity,
   source store ID/name, original product name, optional comparison-store
   name, review decision, and reviewer notes. Keep source fields unmodified,
   use UTF-8 so Hebrew is readable, and flag missing identifiers/names rather
   than silently dropping traceable rows. Confirm whether to commit the
   generated data file or keep it local before exporting.
6. **Stop for review.** The user reviews, corrects, deduplicates, and decides
   which rows become canonical products. Do not invent translations or
   categories. After explicit approval, prefer the existing canonical-product
   admin UI/API. Use pgAdmin only as an explicitly approved operator workflow
   after verifying required fields, constraints, and audit expectations; the
   read-only MCP account must never be used for writes.

## Decisions and constraints

- Treat a product identity as store-specific unless the schema provides a
  reliable cross-store identifier. A matching barcode is evidence for review,
  not automatic proof that two records are the same canonical product.
- Preserve differing names for matched identities and flag them for review.
- Keep traceable records with missing names or identifiers visible as
  exceptions; do not silently omit them from counts or the draft.
- Do not build a bulk-import workflow in this phase. The deliverable is a
  reviewable file for manual correction and subsequent entry through an
  approved workflow.

## Acceptance criteria

- Queries use verified schema and only `SELECT`; no database or catalog writes
  occur during discovery or draft generation.
- The store comparison measures distinct eligible product identities and
  explains missing/duplicate records rather than mistaking row volume for
  catalog coverage.
- The recommended primary and optional comparison store are justified by
  coverage, overlap, and additional unique identities.
- The draft preserves source names and traceable identifiers, handles
  comparison differences explicitly, and is easy to review/edit with Hebrew
  text intact.
- No canonical product, category, or imported-product link is created before
  the reviewed draft and write path are explicitly approved.

## Implementation sequence

1. Inspect the active read-only database connection and relevant schema using
   PostgreSQL MCP tools.
2. Run store/product coverage queries and report the ranking and recommended
   source store(s).
3. After the user confirms the source selection and output-file handling,
   export the CSV and verify row counts, encoding, and representative names.
4. Deliver the draft and stop for review. Do not populate canonical products
   until the user approves the reviewed list and the write approach.
