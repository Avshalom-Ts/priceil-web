const BASE_URL = "/backend-api";

export const ADMIN_DATABASE_TABLES = [
  "chains",
  "stores",
  "products",
  "product_groups",
  "prices",
] as const;
export type AdminDatabaseTableName = (typeof ADMIN_DATABASE_TABLES)[number];
export type AdminCell = string | number | boolean | null;
export type AdminRow = Record<string, AdminCell>;
export type AdminPageSize = 25 | 50 | 75 | 100;
/** The admin list API currently supports only this sort value (updated_at DESC). */
export type AdminSort = "updatedAt";
export interface AdminColumn {
  key: string;
  dbColumn: string;
  label: string;
  type: "text" | "integer" | "decimal" | "boolean" | "date" | "datetime";
  nullable: boolean;
  editable: boolean;
  readOnlyReason?: string;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  precision?: number;
  scale?: number;
  reference?: { table: string; key: string };
}
export interface AdminTable {
  table: AdminDatabaseTableName;
  label: string;
  primaryKey: string;
  canUpdate: boolean;
  canDelete: boolean;
  searchableFields: string[];
  columns: AdminColumn[];
  note?: string;
}
export interface AdminRowsResult {
  items: AdminRow[];
  total: number;
  page: number;
  limit: AdminPageSize;
  totalPages: number;
}
export interface AdminRowDetail {
  item: AdminRow;
  revision: string;
  references: { field: string; table: string; key: string; value: AdminCell }[];
}

export class AdminApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly fieldErrors: Record<string, string> = {},
  ) {
    super(message);
    this.name = "AdminApiError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isCell(value: unknown): value is AdminCell {
  return (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
  );
}
function isRow(value: unknown): value is AdminRow {
  return isRecord(value) && Object.values(value).every(isCell);
}
function isColumn(value: unknown): value is AdminColumn {
  return (
    isRecord(value) &&
    typeof value.key === "string" &&
    /^[A-Za-z][A-Za-z0-9]*$/.test(value.key) &&
    typeof value.dbColumn === "string" &&
    typeof value.label === "string" &&
    typeof value.type === "string" &&
    ["text", "integer", "decimal", "boolean", "date", "datetime"].includes(
      value.type,
    ) &&
    typeof value.nullable === "boolean" &&
    typeof value.editable === "boolean" &&
    ["maxLength", "minimum", "maximum", "precision", "scale"].every(
      (key) =>
        value[key] === undefined ||
        (typeof value[key] === "number" && Number.isFinite(value[key])),
    ) &&
    (value.readOnlyReason === undefined ||
      typeof value.readOnlyReason === "string") &&
    (value.reference === undefined ||
      (isRecord(value.reference) &&
        typeof value.reference.table === "string" &&
        typeof value.reference.key === "string"))
  );
}
function isTable(value: unknown): value is AdminTable {
  return (
    isRecord(value) &&
    ADMIN_DATABASE_TABLES.some((table) => table === value.table) &&
    typeof value.label === "string" &&
    typeof value.primaryKey === "string" &&
    typeof value.canUpdate === "boolean" &&
    typeof value.canDelete === "boolean" &&
    Array.isArray(value.columns) &&
    value.columns.length > 0 &&
    value.columns.every(isColumn) &&
    new Set(value.columns.map((column) => column.key)).size ===
      value.columns.length &&
    value.columns.some((column) => column.key === value.primaryKey) &&
    Array.isArray(value.searchableFields) &&
    value.searchableFields.every((field) => typeof field === "string") &&
    (value.note === undefined || typeof value.note === "string")
  );
}

async function adminFetch<T>(
  path: string,
  decode: (value: unknown) => value is T,
  init: RequestInit = {},
): Promise<T> {
  const response = await fetch(`/api/admin/database${path}`, {
    ...init,
    cache: "no-store",
    credentials: "same-origin",
  });
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new AdminApiError(
      response.ok ? 502 : response.status,
      "התקבלה תשובה לא תקינה מהשרת",
    );
  }
  if (!response.ok) {
    const message =
      isRecord(body) && typeof body.message === "string"
        ? body.message
        : isRecord(body) && typeof body.error === "string"
          ? body.error
          : "הבקשה נכשלה";
    const fieldErrors =
      isRecord(body) && isRecord(body.fieldErrors)
        ? Object.fromEntries(
            Object.entries(body.fieldErrors).filter(
              (entry): entry is [string, string] =>
                typeof entry[1] === "string",
            ),
          )
        : {};
    throw new AdminApiError(response.status, message, fieldErrors);
  }
  if (!isRecord(body) || body.success !== true || !decode(body.data))
    throw new AdminApiError(502, "מבנה הנתונים שהתקבל מהשרת אינו תקין");
  return body.data;
}

export function getAdminTables(signal?: AbortSignal): Promise<AdminTable[]> {
  return adminFetch(
    "/tables",
    (value): value is AdminTable[] =>
      Array.isArray(value) &&
      value.every(isTable) &&
      new Set(value.map((table) => table.table)).size === value.length,
    { signal },
  );
}
export function getAdminRows(
  table: AdminDatabaseTableName,
  query: {
    q: string;
    page: number;
    limit: AdminPageSize;
    sort?: AdminSort;
    canonicalCategoryId?: string;
    unlinked?: boolean;
    lang?: "he" | "en" | "ru";
  },
  signal?: AbortSignal,
): Promise<AdminRowsResult> {
  const params = new URLSearchParams({
    q: query.q,
    page: String(query.page),
    limit: String(query.limit),
  });
  if (query.sort) params.set("sort", query.sort);
  if (query.canonicalCategoryId)
    params.set("canonicalCategoryId", query.canonicalCategoryId);
  if (query.unlinked) params.set("unlinked", "true");
  if (query.lang) params.set("lang", query.lang);
  return adminFetch(
    `/${table}?${params}`,
    (value): value is AdminRowsResult =>
      isRecord(value) &&
      Array.isArray(value.items) &&
      value.items.every(isRow) &&
      ["total", "page", "totalPages"].every(
        (key) =>
          typeof value[key] === "number" &&
          Number.isSafeInteger(value[key]) &&
          value[key] >= 0,
      ) &&
      typeof value.limit === "number" &&
      [25, 50, 75, 100].includes(value.limit),
    { signal },
  );
}
function isDetail(value: unknown): value is AdminRowDetail {
  return (
    isRecord(value) &&
    isRow(value.item) &&
    typeof value.revision === "string" &&
    /^[a-f0-9]{64}$/.test(value.revision) &&
    Array.isArray(value.references) &&
    value.references.every(
      (reference) =>
        isRecord(reference) &&
        typeof reference.field === "string" &&
        typeof reference.table === "string" &&
        typeof reference.key === "string" &&
        isCell(reference.value),
    )
  );
}
export function getAdminRow(
  table: AdminDatabaseTableName,
  id: string,
  signal?: AbortSignal,
): Promise<AdminRowDetail> {
  return adminFetch(`/${table}/${encodeURIComponent(id)}`, isDetail, {
    signal,
  });
}
export function updateAdminRow(
  table: AdminDatabaseTableName,
  id: string,
  changes: AdminRow,
  revision: string,
): Promise<AdminRowDetail> {
  return adminFetch(`/${table}/${encodeURIComponent(id)}`, isDetail, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ changes, revision }),
  });
}
export function deleteAdminRow(
  table: AdminDatabaseTableName,
  id: string,
  revision: string,
): Promise<{ deleted: true; id: string | number }> {
  return adminFetch(
    `/${table}/${encodeURIComponent(id)}`,
    (value): value is { deleted: true; id: string | number } =>
      isRecord(value) &&
      value.deleted === true &&
      (typeof value.id === "string" || typeof value.id === "number"),
    {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ revision }),
    },
  );
}

export interface CatalogCategory {
  id: string;
  labels: { he: string; en: string; ru: string };
  updatedAt: string;
  revision: string;
}

export interface CatalogCategoryMutation {
  item: Omit<CatalogCategory, "revision"> & { revision?: string };
  revision: string;
}

export interface CanonicalProduct {
  id: string;
  names: { he: string; en: string; ru: string };
  categoryId: string | null;
  categoryLabel?: string | null;
  version: number;
  updatedAt?: string;
}

export interface CatalogMutationResult {
  summary: {
    requested: number;
    updated?: number;
    unchanged?: number;
    failed?: number;
    linked?: number;
  };
  results: Array<{
    canonicalProductId?: string;
    itemCode?: string;
    status: string;
    message?: string;
  }>;
}

export interface CanonicalLinksResult {
  items: AdminRow[];
  total: number;
  page: number;
  limit: number;
  version?: number;
}

function isStringRecord(
  value: unknown,
  keys: readonly string[],
): value is Record<(typeof keys)[number], string> {
  return (
    isRecord(value) &&
    keys.every((key) => typeof value[key] === "string")
  );
}

function isCatalogCategory(value: unknown): value is CatalogCategory {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    isStringRecord(value.labels, ["he", "en", "ru"]) &&
    typeof value.updatedAt === "string" &&
    typeof value.revision === "string" &&
    /^[a-f0-9]{64}$/.test(value.revision)
  );
}

function isCanonicalProduct(value: unknown): value is CanonicalProduct {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    isStringRecord(value.names, ["he", "en", "ru"]) &&
    (value.categoryId === null || typeof value.categoryId === "string") &&
    (value.categoryLabel === undefined ||
      value.categoryLabel === null ||
      typeof value.categoryLabel === "string") &&
    typeof value.version === "number" &&
    Number.isSafeInteger(value.version) &&
    value.version > 0 &&
    (value.updatedAt === undefined || typeof value.updatedAt === "string")
  );
}

async function catalogFetch<T>(
  path: string,
  decode: (value: unknown) => value is T,
  init: RequestInit = {},
): Promise<T> {
  const response = await fetch(`/api/admin/catalog${path}`, {
    ...init,
    cache: "no-store",
    credentials: "same-origin",
  });
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new AdminApiError(
      response.ok ? 502 : response.status,
      "התקבלה תשובה לא תקינה מהשרת",
    );
  }
  if (!response.ok) {
    const message =
      isRecord(body) && typeof body.message === "string"
        ? body.message
        : "הבקשה נכשלה";
    const fieldErrors =
      isRecord(body) && isRecord(body.fieldErrors)
        ? Object.fromEntries(
            Object.entries(body.fieldErrors).filter(
              (entry): entry is [string, string] =>
                typeof entry[1] === "string",
            ),
          )
        : {};
    throw new AdminApiError(response.status, message, fieldErrors);
  }
  if (!isRecord(body) || body.success !== true || !decode(body.data))
    throw new AdminApiError(502, "מבנה הנתונים שהתקבל מהשרת אינו תקין");
  return body.data;
}

function isCategoryList(
  value: unknown,
): value is { items: CatalogCategory[] } {
  return (
    isRecord(value) &&
    Array.isArray(value.items) &&
    value.items.every(isCatalogCategory)
  );
}

export function getCatalogCategories(
  signal?: AbortSignal,
): Promise<{ items: CatalogCategory[] }> {
  return catalogFetch("/database/categories", isCategoryList, { signal });
}

export function createCatalogCategory(input: {
  id: string;
  labels: CatalogCategory["labels"];
}): Promise<CatalogCategoryMutation> {
  return catalogFetch(
    "/database/categories",
    (value): value is CatalogCategoryMutation =>
      isRecord(value) &&
      isRecord(value.item) &&
      typeof value.item.id === "string" &&
      isStringRecord(value.item.labels, ["he", "en", "ru"]) &&
      typeof value.item.updatedAt === "string" &&
      (value.item.revision === undefined ||
        typeof value.item.revision === "string") &&
      typeof value.revision === "string" &&
      /^[a-f0-9]{64}$/.test(value.revision),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
  );
}

export function updateCatalogCategory(
  id: string,
  revision: string,
  labels: CatalogCategory["labels"],
): Promise<CatalogCategoryMutation> {
  return catalogFetch(
    `/database/categories/${encodeURIComponent(id)}`,
    (value): value is CatalogCategoryMutation =>
      isRecord(value) &&
      isRecord(value.item) &&
      typeof value.item.id === "string" &&
      isStringRecord(value.item.labels, ["he", "en", "ru"]) &&
      typeof value.item.updatedAt === "string" &&
      (value.item.revision === undefined ||
        typeof value.item.revision === "string") &&
      typeof value.revision === "string" &&
      /^[a-f0-9]{64}$/.test(value.revision),
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ revision, labels }),
    },
  );
}

export function deleteCatalogCategory(
  id: string,
  revision: string,
): Promise<{ deleted: true; id: string }> {
  return catalogFetch(
    `/database/categories/${encodeURIComponent(id)}`,
    (value): value is { deleted: true; id: string } =>
      isRecord(value) && value.deleted === true && typeof value.id === "string",
    {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ revision }),
    },
  );
}

function isCanonicalList(
  value: unknown,
): value is {
  items: CanonicalProduct[];
  total: number;
  page: number;
  limit: number;
} {
  return (
    isRecord(value) &&
    Array.isArray(value.items) &&
    value.items.every(isCanonicalProduct) &&
    ["total", "page", "limit"].every(
      (key) =>
        typeof value[key] === "number" &&
        Number.isSafeInteger(value[key]) &&
        value[key] >= 0,
    )
  );
}

export function getCanonicalProducts(
  query: { q: string; page: number; limit: number; categoryId?: string },
  signal?: AbortSignal,
): Promise<{
  items: CanonicalProduct[];
  total: number;
  page: number;
  limit: number;
}> {
  const params = new URLSearchParams({
    q: query.q,
    page: String(query.page),
    limit: String(query.limit),
  });
  if (query.categoryId) params.set("categoryId", query.categoryId);
  return catalogFetch(`/canonical-products?${params}`, isCanonicalList, {
    signal,
  });
}

export function getCanonicalProduct(
  id: string,
  signal?: AbortSignal,
): Promise<CanonicalProduct> {
  return catalogFetch(
    `/canonical-products/${encodeURIComponent(id)}`,
    isCanonicalProduct,
    { signal },
  );
}

export function createCanonicalProduct(input: {
  names: CanonicalProduct["names"];
  categoryId: string | null;
}): Promise<CanonicalProduct> {
  return catalogFetch("/canonical-products", isCanonicalProduct, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function updateCanonicalProduct(
  id: string,
  version: number,
  input: {
    names: CanonicalProduct["names"];
    categoryId: string | null;
  },
): Promise<CanonicalProduct> {
  return catalogFetch(
    `/canonical-products/${encodeURIComponent(id)}`,
    isCanonicalProduct,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...input, version }),
    },
  );
}

export function deleteCanonicalProduct(
  id: string,
  version: number,
): Promise<{ deleted: true; id: string }> {
  return catalogFetch(
    `/canonical-products/${encodeURIComponent(id)}`,
    (value): value is { deleted: true; id: string } =>
      isRecord(value) && value.deleted === true && typeof value.id === "string",
    {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version }),
    },
  );
}

function isMutationResult(value: unknown): value is CatalogMutationResult {
  return (
    isRecord(value) &&
    isRecord(value.summary) &&
    typeof value.summary.requested === "number" &&
    Array.isArray(value.results) &&
    value.results.every(
      (result) =>
        isRecord(result) &&
        typeof result.status === "string" &&
        (result.itemCode === undefined ||
          typeof result.itemCode === "string") &&
        (result.canonicalProductId === undefined ||
          typeof result.canonicalProductId === "string") &&
        (result.message === undefined || typeof result.message === "string"),
    )
  );
}

export function assignCanonicalProductsToCategory(
  categoryId: string,
  products: Array<{ canonicalProductId: string; version: number }>,
): Promise<CatalogMutationResult> {
  return catalogFetch(
    "/database/products/category-assignments",
    isMutationResult,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ categoryId, products }),
    },
  );
}

function isCanonicalLinksResult(
  value: unknown,
): value is CanonicalLinksResult {
  return (
    isRecord(value) &&
    Array.isArray(value.items) &&
    value.items.every(isRow) &&
    ["total", "page", "limit"].every(
      (key) =>
        typeof value[key] === "number" &&
        Number.isSafeInteger(value[key]) &&
        value[key] >= 0,
    ) &&
    (value.version === undefined ||
      (typeof value.version === "number" &&
        Number.isSafeInteger(value.version) &&
        value.version > 0))
  );
}

export function getCanonicalProductLinks(
  id: string,
  query: { page: number; limit: number },
  signal?: AbortSignal,
): Promise<CanonicalLinksResult> {
  const params = new URLSearchParams({
    page: String(query.page),
    limit: String(query.limit),
  });
  return catalogFetch(
    `/canonical-products/${encodeURIComponent(id)}/links?${params}`,
    isCanonicalLinksResult,
    { signal },
  );
}

export function linkImportedProducts(
  id: string,
  version: number,
  products: Array<{ itemCode: string; revision: string }>,
): Promise<{ version: number; results: CatalogMutationResult["results"] }> {
  return catalogFetch(
    `/canonical-products/${encodeURIComponent(id)}/links`,
    (value): value is {
      version: number;
      results: CatalogMutationResult["results"];
    } =>
      isRecord(value) &&
      typeof value.version === "number" &&
      Number.isSafeInteger(value.version) &&
      Array.isArray(value.results) &&
      value.results.every(
        (result) =>
          isRecord(result) &&
          typeof result.status === "string" &&
          (result.itemCode === undefined ||
            typeof result.itemCode === "string") &&
          (result.message === undefined || typeof result.message === "string"),
      ),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version, products }),
    },
  );
}

export function unlinkImportedProduct(
  id: string,
  itemCode: string,
  version: number,
  revision: string,
): Promise<{ version: number }> {
  return catalogFetch(
    `/canonical-products/${encodeURIComponent(id)}/links/${encodeURIComponent(itemCode)}`,
    (value): value is { version: number } =>
      isRecord(value) &&
      typeof value.version === "number" &&
      Number.isSafeInteger(value.version),
    {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version, revision }),
    },
  );
}

export interface Product {
  itemCode: string;
  itemName: string;
  /**
   * Last app write time of the row (ISO UTC). Present on full entity
   * responses; omitted in store-search projections like /products/:storeId/like.
   */
  updatedAt?: string;
}

export interface ProductPrice {
  price: string;
  priceUpdateDate: string;
  storeId: number;
  storeName: string;
  city: string;
  address: string;
  chain: string;
}

export interface Store {
  id: number;
  storeName: string;
  city: string;
  address: string;
  latitude?: number | null;
  longitude?: number | null;
  /** Last app write time of the store row (ISO UTC). */
  updatedAt: string;
  chain: {
    chainId: string;
    chainName: string;
    /** Last app write time of the chain row (ISO UTC). */
    updatedAt: string;
  };
}

export interface StoreChain {
  chainId: string;
  chainName: string;
  /** Last app write time of the chain row (ISO UTC). */
  updatedAt: string;
  storeCount: number;
}

export interface SearchProductsResult {
  bestMatch: Product | null;
  allOthers: Product[];
  total: number;
  page: number;
  limit: number;
}

export type SearchInStoreProduct = Product & {
  price: string;
  priceUpdateDate: string;
  storeId: number;
  storeName: string;
  city: string;
  address: string;
  chain: string;
  groupId: number | null;
  unitQty: string;
  quantity: string;
  isWeighted: boolean;
};

export interface SearchInStoreResult {
  bestMatch: SearchInStoreProduct | null;
  allOthers: SearchInStoreProduct[];
  total: number;
  page: number;
  limit: number;
}

export interface StoresResult {
  items: Store[];
  total: number;
  page: number;
  limit: number;
}

/**
 * Fetches data from the backend API and unwraps the standard envelope.
 * @param path - The API endpoint path (e.g., "/products").
 * @returns A promise that resolves to the unwrapped data of type T.
 * @throws If the API request fails or returns an error status.
 * @example
 * apiFetch("/products").then(data => console.log(data));
 */
async function apiFetch<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`);
  if (!res.ok) throw new Error(`API error ${res.status}`);
  const json = await res.json();
  // unwrap the standard envelope
  return (json.data ?? json) as T;
}

/**
 * Searches for products by name or barcode.
 * @param q - The search query (product name or barcode).
 * @param page - The page number for pagination (default is 1).
 * @param limit - The number of results per page (default is 20).
 * @returns A promise that resolves to a SearchProductsResult object containing the search results.
 * @throws If the API request fails or returns an error status.
 * @example
 * searchProducts("Milk").then(results => console.log(results));
 */
export async function searchProducts(
  q: string,
  page = 1,
  limit = 20,
): Promise<SearchProductsResult> {
  return apiFetch(
    `/products?q=${encodeURIComponent(q)}&page=${page}&limit=${limit}`,
  );
}

/**
 * Searches for products in a specific store by name or barcode.
 * @param q - The search query (product name or barcode).
 * @param storeId - The ID of the store to search in.
 * @param page - The page number for pagination (default is 1).
 * @param limit - The number of results per page (default is 20).
 * @returns A promise that resolves to a SearchInStoreResult object containing the search results.
 * @throws If the API request fails or returns an error status.
 * @example
 * searchProductsInStore("Milk", 1).then(results => console.log(results));
 */
export async function searchProductsInStore(
  q: string,
  storeId: number,
  page = 1,
  limit = 20,
): Promise<SearchInStoreResult> {
  return apiFetch(
    `/products/${storeId}/like?q=${encodeURIComponent(q)}&page=${page}&limit=${limit}`,
  );
}

/**
 * Returns the prices of a product across all stores.
 * @param barcode - The barcode of the product.
 * @returns A promise that resolves to an object containing the product and its prices in various stores.
 * @throws If the API request fails or returns an error status.
 * @example
 * getProductPrices("1234567890123").then(({ product, prices }) => console.log(product, prices));
 */
export async function getProductPrices(
  barcode: string,
): Promise<{ product: Product; prices: ProductPrice[] }> {
  return apiFetch(`/products/${barcode}/prices`);
}

/**
 * Returns the price of a product in a specific store.
 * @param barcode - The barcode of the product.
 * @param storeId - The ID of the store.
 * @returns A promise that resolves to a ProductPrice object.
 * @throws If the API request fails or returns an error status.
 * @example
 * getProductPriceInStore("1234567890123", 1).then(price => console.log(price));
 */
export async function getProductPriceInStore(
  barcode: string,
  storeId: number,
): Promise<ProductPrice> {
  return apiFetch(`/products/${barcode}/prices/${storeId}`);
}

/**
 * Returns a list of stores, optionally filtered by city and/or chain.
 * @param city - Optional city name to filter stores.
 * @param chain - Optional chain name to filter stores.
 * @returns A promise that resolves to a StoresResult object containing the list of stores.
 * @throws If the API request fails or returns an error status.
 * @example
 * getStores("Tel Aviv", "SuperMart").then(stores => console.log(stores));
 */
export async function getStores(
  city?: string,
  chain?: string,
): Promise<StoresResult> {
  const params = new URLSearchParams({ limit: "500" });
  if (city) params.set("city", city);
  if (chain) params.set("chain", chain);
  return apiFetch(`/stores?${params.toString()}`);
}

/**
 * Returns a list of store chains available in the system.
 * @returns An array of StoreChain objects.
 * @throws If the API request fails or returns an error status.
 * @example
 * getChains().then(chains => console.log(chains));
 */
export async function getChains(): Promise<StoreChain[]> {
  return apiFetch("/stores/chains");
}

/**
 * Given latitude and longitude, returns the nearest city name using a reverse geocoding API.
 * @param lat - The latitude of the location.
 * @param lon - The longitude of the location.
 * @returns The name of the nearest city.
 * @throws If the geocoding API request fails or returns an error status.
 * @example
 * https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=31.960035&longitude=34.883198&localityLanguage=he
 */
export async function getCurrentCity(
  lat: number,
  lon: number,
): Promise<string> {
  const cityResult: Response = await fetch(
    `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=he`,
  );
  if (!cityResult.ok)
    throw new Error(`Geocoding API error ${cityResult.status}`);
  const cityJson = await cityResult.json();
  return (
    cityJson.city ||
    cityJson.locality ||
    cityJson.principalSubdivision ||
    "Unknown location"
  );
}
