"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import {
  Link2,
  LoaderCircle,
  RefreshCw,
  Search,
  Trash2,
  Unlink,
} from "lucide-react";
import {
  AdminApiError,
  createCanonicalProduct,
  deleteCanonicalProduct,
  getAdminRow,
  getAdminRows,
  getCanonicalProduct,
  getCanonicalProductLinks,
  getCanonicalProducts,
  getCatalogCategories,
  linkImportedProducts,
  unlinkImportedProduct,
  updateCanonicalProduct,
} from "@/lib/api";
import type {
  AdminRow,
  AdminRowsResult,
  CanonicalLinksResult,
  CanonicalProduct,
  CatalogCategory,
} from "@/lib/api";
import { adminErrorMessage } from "@/lib/admin-database";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const blankNames = { he: "", en: "", ru: "" };

function rowText(row: AdminRow, key: string): string {
  const value = row[key];
  return typeof value === "string" || typeof value === "number"
    ? String(value)
    : "";
}

function productOutcomeText(status: string): string {
  switch (status) {
    case "linked":
      return "הקישור נשמר";
    case "unchanged":
      return "כבר מקושר למוצר הקנוני שנבחר";
    case "conflict":
      return "נתוני המוצר השתנו. יש לרענן ולבדוק לפני ניסיון חוזר.";
    case "not_found":
      return "המוצר המיובא לא נמצא עוד.";
    case "already_linked":
      return "המוצר כבר מקושר למוצר קנוני אחר. יש לנתק אותו במפורש לפני שיוך מחדש.";
    default:
      return status;
  }
}

function requestError(error: unknown): string {
  if (error instanceof AdminApiError && Object.keys(error.fieldErrors).length)
    return Object.entries(error.fieldErrors)
      .map(([field, message]) => `${field}: ${message}`)
      .join(" · ");
  if (error instanceof AdminApiError && error.status === 409)
    return "הנתונים השתנו במקביל. הטופס נשמר; יש לטעון את הרשומה העדכנית, לבדוק אותה ורק אז לנסות שוב.";
  return adminErrorMessage(error);
}

export function CanonicalLinkingWorkspace() {
  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [categoryError, setCategoryError] = useState<unknown>(null);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoriesReload, setCategoriesReload] = useState(0);

  const [canonicalSearchInput, setCanonicalSearchInput] = useState("");
  const [canonicalQuery, setCanonicalQuery] = useState("");
  const [canonicalPage, setCanonicalPage] = useState(1);
  const [canonicalReload, setCanonicalReload] = useState(0);
  const [canonicalResult, setCanonicalResult] = useState<{
    key: string;
    data?: {
      items: CanonicalProduct[];
      total: number;
      totalPages: number;
    };
    error?: unknown;
  }>({ key: "" });
  const [selectedCanonical, setSelectedCanonical] =
    useState<CanonicalProduct | null>(null);
  const [creatingCanonical, setCreatingCanonical] = useState(false);
  const [canonicalNames, setCanonicalNames] = useState(blankNames);
  const [canonicalCategoryId, setCanonicalCategoryId] = useState("");
  const [canonicalBusy, setCanonicalBusy] = useState(false);
  const [canonicalFormError, setCanonicalFormError] = useState("");
  const [canonicalNotice, setCanonicalNotice] = useState("");

  const [importSearchInput, setImportSearchInput] = useState("");
  const [importQuery, setImportQuery] = useState("");
  const [importPage, setImportPage] = useState(1);
  const [unlinkedOnly, setUnlinkedOnly] = useState(false);
  const [importReload, setImportReload] = useState(0);
  const [importResult, setImportResult] = useState<{
    key: string;
    data?: AdminRowsResult;
    error?: unknown;
  }>({ key: "" });
  const [selectedImports, setSelectedImports] = useState<Map<string, string>>(
    () => new Map(),
  );
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkError, setLinkError] = useState("");
  const [linkResults, setLinkResults] = useState<
    Array<{ itemCode: string; status: string; message?: string }>
  >([]);

  const [linksPage, setLinksPage] = useState(1);
  const [linksReload, setLinksReload] = useState(0);
  const [linksResult, setLinksResult] = useState<{
    key: string;
    data?: CanonicalLinksResult;
    error?: unknown;
  }>({ key: "" });
  const [unlinking, setUnlinking] = useState<string | null>(null);
  const [linksError, setLinksError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    getCatalogCategories(controller.signal)
      .then(({ items }) => {
        if (!controller.signal.aborted) setCategories(items);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setCategoryError(error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setCategoriesLoading(false);
      });
    return () => controller.abort();
  }, [categoriesReload]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = canonicalSearchInput.trim();
      if (next !== canonicalQuery) {
        setCanonicalQuery(next);
        setCanonicalPage(1);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [canonicalSearchInput, canonicalQuery]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = importSearchInput.trim();
      if (next !== importQuery) {
        setImportQuery(next);
        setImportPage(1);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [importSearchInput, importQuery]);

  useEffect(() => {
    setSelectedImports(new Map());
    setLinkResults([]);
    setLinkError("");
  }, [importSearchInput, importPage, unlinkedOnly, selectedCanonical?.id]);

  const canonicalKey = JSON.stringify([
    canonicalQuery,
    canonicalPage,
    canonicalReload,
  ]);
  useEffect(() => {
    const controller = new AbortController();
    getCanonicalProducts(
      { q: canonicalQuery, page: canonicalPage, limit: 25 },
      controller.signal,
    )
      .then((data) => {
        if (!controller.signal.aborted)
          setCanonicalResult({
            key: canonicalKey,
            data: {
              ...data,
              totalPages: Math.max(1, Math.ceil(data.total / data.limit)),
            },
          });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setCanonicalResult({ key: canonicalKey, error });
      });
    return () => controller.abort();
  }, [canonicalQuery, canonicalPage, canonicalReload, canonicalKey]);

  const importKey = JSON.stringify([
    importQuery,
    importPage,
    unlinkedOnly,
    importReload,
  ]);
  useEffect(() => {
    const controller = new AbortController();
    getAdminRows(
      "products",
      {
        q: importQuery,
        page: importPage,
        limit: 100,
        sort: "updatedAt",
        unlinked: unlinkedOnly,
        lang: "he",
      },
      controller.signal,
    )
      .then((data) => {
        if (!controller.signal.aborted) setImportResult({ key: importKey, data });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setImportResult({ key: importKey, error });
      });
    return () => controller.abort();
  }, [importQuery, importPage, unlinkedOnly, importReload, importKey]);

  const selectedCanonicalId = selectedCanonical?.id;
  const selectedCanonicalVersion = selectedCanonical?.version;
  const linksKey = JSON.stringify([
    selectedCanonicalId,
    linksPage,
    linksReload,
  ]);
  useEffect(() => {
    if (!selectedCanonicalId) return;
    const controller = new AbortController();
    getCanonicalProductLinks(
      selectedCanonicalId,
      { page: linksPage, limit: 25 },
      controller.signal,
    )
      .then((data) => {
        if (controller.signal.aborted) return;
        setLinksResult({ key: linksKey, data });
        if (data.version && data.version !== selectedCanonicalVersion)
          setSelectedCanonical((current) =>
            current?.id === selectedCanonicalId
              ? { ...current, version: data.version! }
              : current,
          );
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setLinksResult({ key: linksKey, error });
      });
    return () => controller.abort();
  }, [
    selectedCanonicalId,
    selectedCanonicalVersion,
    linksPage,
    linksReload,
    linksKey,
  ]);

  const currentCanonicalData =
    canonicalResult.key === canonicalKey ? canonicalResult.data : undefined;
  const canonicalListError =
    canonicalResult.key === canonicalKey ? canonicalResult.error : undefined;
  const canonicalLoading =
    canonicalSearchInput.trim() !== canonicalQuery ||
    (!currentCanonicalData && !canonicalListError);
  const currentImportData =
    importResult.key === importKey ? importResult.data : undefined;
  const importListError =
    importResult.key === importKey ? importResult.error : undefined;
  const importLoading =
    importSearchInput.trim() !== importQuery ||
    (!currentImportData && !importListError);
  const currentLinks =
    linksResult.key === linksKey ? linksResult.data : undefined;
  const linksLoading =
    !!selectedCanonical &&
    !currentLinks &&
    !(linksResult.key === linksKey && linksResult.error);
  const currentLinksError =
    linksResult.key === linksKey ? linksResult.error : undefined;

  function chooseCanonical(product: CanonicalProduct) {
    setSelectedCanonical(product);
    setCreatingCanonical(false);
    setCanonicalNames(product.names);
    setCanonicalCategoryId(product.categoryId ?? "");
    setCanonicalFormError("");
    setCanonicalNotice("");
    setLinksPage(1);
    setLinksError("");
  }

  function startCanonicalCreate() {
    setSelectedCanonical(null);
    setCreatingCanonical(true);
    setCanonicalNames(blankNames);
    setCanonicalCategoryId("");
    setCanonicalFormError("");
    setCanonicalNotice("");
    setLinksPage(1);
  }

  async function saveCanonical(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCanonicalFormError("");
    setCanonicalNotice("");
    const names = {
      he: canonicalNames.he.trim(),
      en: canonicalNames.en.trim(),
      ru: canonicalNames.ru.trim(),
    };
    if (Object.values(names).some((name) => !name || name.length > 255)) {
      setCanonicalFormError("יש למלא את שלושת השמות, עד 255 תווים לכל שפה.");
      return;
    }
    if (
      canonicalCategoryId &&
      !categories.some((category) => category.id === canonicalCategoryId)
    ) {
      setCanonicalFormError("הקטגוריה שנבחרה אינה קיימת עוד. יש לרענן את הקטגוריות.");
      return;
    }
    setCanonicalBusy(true);
    try {
      const input = {
        names,
        categoryId: canonicalCategoryId || null,
      };
      const product =
        selectedCanonical && !creatingCanonical
          ? await updateCanonicalProduct(
              selectedCanonical.id,
              selectedCanonical.version,
              input,
            )
          : await createCanonicalProduct(input);
      chooseCanonical(product);
      setCanonicalNotice(
        creatingCanonical
          ? "המוצר הקנוני נוצר בהצלחה."
          : "המוצר הקנוני עודכן בהצלחה.",
      );
      setCanonicalReload((value) => value + 1);
      setLinksReload((value) => value + 1);
    } catch (error) {
      setCanonicalFormError(requestError(error));
    } finally {
      setCanonicalBusy(false);
    }
  }

  async function reloadCanonical() {
    if (!selectedCanonical) return;
    setCanonicalBusy(true);
    setCanonicalFormError("");
    try {
      const fresh = await getCanonicalProduct(selectedCanonical.id);
      chooseCanonical(fresh);
      setCanonicalNotice("הפרטים העדכניים נטענו. יש לבדוק אותם לפני שמירה.");
    } catch (error) {
      setCanonicalFormError(requestError(error));
    } finally {
      setCanonicalBusy(false);
    }
  }

  async function removeCanonical() {
    if (!selectedCanonical) return;
    if (
      !window.confirm(
        `למחוק את "${selectedCanonical.names.he}"? המחיקה תנתק את המוצרים המיובאים המשויכים, אך לא תמחק אותם או את המחירים שלהם.`,
      )
    )
      return;
    setCanonicalBusy(true);
    setCanonicalFormError("");
    setCanonicalNotice("");
    try {
      await deleteCanonicalProduct(
        selectedCanonical.id,
        selectedCanonical.version,
      );
      setSelectedCanonical(null);
      setCreatingCanonical(false);
      setCanonicalNames(blankNames);
      setCanonicalCategoryId("");
      setCanonicalNotice("המוצר הקנוני נמחק; המוצרים והמחירים המיובאים נשמרו.");
      setCanonicalReload((value) => value + 1);
      setLinksReload((value) => value + 1);
    } catch (error) {
      setCanonicalFormError(requestError(error));
    } finally {
      setCanonicalBusy(false);
    }
  }

  function toggleImport(row: AdminRow) {
    const itemCode = rowText(row, "itemCode");
    const revision = rowText(row, "revision");
    if (!itemCode || !/^[a-f0-9]{64}$/.test(revision)) return;
    setSelectedImports((current) => {
      const next = new Map(current);
      if (next.has(itemCode)) next.delete(itemCode);
      else if (next.size < 100) next.set(itemCode, revision);
      return next;
    });
  }

  function toggleAllImports() {
    const rows = currentImportData?.items ?? [];
    if (!rows.length) return;
    const selectedAll = rows.every((row) =>
      selectedImports.has(rowText(row, "itemCode")),
    );
    setSelectedImports((current) => {
      const next = new Map(current);
      if (selectedAll)
        rows.forEach((row) => next.delete(rowText(row, "itemCode")));
      else
        rows.forEach((row) => {
          const itemCode = rowText(row, "itemCode");
          const revision = rowText(row, "revision");
          if (
            next.size < 100 &&
            itemCode &&
            /^[a-f0-9]{64}$/.test(revision)
          )
            next.set(itemCode, revision);
        });
      return next;
    });
  }

  async function saveLinks() {
    if (!selectedCanonical || selectedImports.size === 0 || linkBusy) return;
    setLinkBusy(true);
    setLinkError("");
    setLinkResults([]);
    const selectedEntries = [...selectedImports];
    try {
      const result = await linkImportedProducts(
        selectedCanonical.id,
        selectedCanonical.version,
        selectedEntries.map(([itemCode, revision]) => ({ itemCode, revision })),
      );
      const outcomes = result.results.map((item, index) => ({
        itemCode: item.itemCode ?? selectedEntries[index]?.[0] ?? "",
        status: item.status,
        message: item.message,
      }));
      setSelectedCanonical((current) =>
        current?.id === selectedCanonical.id
          ? { ...current, version: result.version }
          : current,
      );
      setLinkResults(outcomes);
      const completed = new Set(
        outcomes
          .filter(
            (item) => item.status === "linked" || item.status === "unchanged",
          )
          .map((item) => item.itemCode)
          .filter(Boolean),
      );
      setSelectedImports((current) => {
        const next = new Map(current);
        completed.forEach((itemCode) => next.delete(itemCode));
        return next;
      });
      setLinksReload((value) => value + 1);
      setImportReload((value) => value + 1);
      if (completed.size === selectedEntries.length) {
        setImportSearchInput("");
        setImportQuery("");
        setImportPage(1);
      }
    } catch (error) {
      setLinkError(requestError(error));
    } finally {
      setLinkBusy(false);
    }
  }

  async function removeLink(itemCode: string) {
    if (!selectedCanonical) return;
    if (
      !window.confirm(
        `לנתק את המוצר המיובא ${itemCode} מהמוצר הקנוני? לא יימחקו נתוני המוצר או המחירים.`,
      )
    )
      return;
    setUnlinking(itemCode);
    setLinksError("");
    try {
      const [canonical, product] = await Promise.all([
        getCanonicalProduct(selectedCanonical.id),
        getAdminRow("products", itemCode),
      ]);
      if (!/^[a-f0-9]{64}$/.test(product.revision))
        throw new AdminApiError(502, "לא התקבלה גרסה תקינה של המוצר המיובא.");
      const result = await unlinkImportedProduct(
        canonical.id,
        itemCode,
        canonical.version,
        product.revision,
      );
      setSelectedCanonical((current) =>
        current?.id === canonical.id
          ? { ...canonical, version: result.version }
          : current,
      );
      setLinksReload((value) => value + 1);
      setImportReload((value) => value + 1);
    } catch (error) {
      setLinksError(requestError(error));
    } finally {
      setUnlinking(null);
    }
  }

  return (
    <div className="min-w-0 space-y-6">
      <header className="space-y-3">
        <div>
          <h1 className="text-2xl font-bold">קישור מוצרים מיובאים</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            בחרו מוצר קנוני וקשרו אליו מוצרים מיובאים. שיוך קיים לא יועבר אוטומטית; יש לנתק אותו במפורש תחילה.
          </p>
        </div>
        <nav className="flex flex-wrap gap-2" aria-label="כלי קטלוג">
          <Button asChild size="sm" variant="outline">
            <Link href="/admin/catalog/categories">שיוך מוצרים לקטגוריות</Link>
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link href="/admin/database">ניהול נתוני קטלוג</Link>
          </Button>
        </nav>
      </header>

      <form
        className="space-y-4 rounded-xl border p-4 sm:p-5"
        onSubmit={(event) => void saveCanonical(event)}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold">
              {creatingCanonical || !selectedCanonical
                ? "יצירת מוצר קנוני"
                : "פרטי המוצר הקנוני שנבחר"}
            </h2>
            <p className="text-sm text-muted-foreground">
              יש לשמור שמות שנבדקו ואושרו. השדות המקוריים של מוצרים מיובאים אינם משתנים.
            </p>
          </div>
          {selectedCanonical && !creatingCanonical && (
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" disabled={canonicalBusy} onClick={() => void reloadCanonical()}>
                <RefreshCw /> טעינת גרסה עדכנית
              </Button>
              <Button type="button" size="sm" variant="destructive" disabled={canonicalBusy} onClick={() => void removeCanonical()}>
                <Trash2 /> מחיקת קנוני
              </Button>
            </div>
          )}
        </div>
        {selectedCanonical && (
          <p className="text-xs text-muted-foreground">
            מזהה: <bdi dir="ltr" className="font-mono">{selectedCanonical.id}</bdi> · גרסה {selectedCanonical.version}
          </p>
        )}
        <div className="grid gap-3 md:grid-cols-3">
          {([
            ["he", "שם קנוני בעברית"],
            ["en", "שם קנוני באנגלית"],
            ["ru", "שם קנוני ברוסית"],
          ] as const).map(([key, title]) => (
            <div key={key} className="space-y-1.5">
              <label htmlFor={`canonical-${key}`} className="text-sm font-medium">{title}</label>
              <Input
                id={`canonical-${key}`}
                dir={key === "he" ? "rtl" : "auto"}
                value={canonicalNames[key]}
                maxLength={255}
                required
                onChange={(event) =>
                  setCanonicalNames((current) => ({
                    ...current,
                    [key]: event.target.value,
                  }))
                }
              />
            </div>
          ))}
        </div>
        <div className="max-w-xl space-y-1.5">
          <label htmlFor="canonical-category" className="text-sm font-medium">קטגוריה</label>
          <select
            id="canonical-category"
            className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
            value={canonicalCategoryId}
            disabled={categoriesLoading || !!categoryError}
            onChange={(event) => setCanonicalCategoryId(event.target.value)}
          >
            <option value="">ללא קטגוריה</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.labels.he} ({category.id})
              </option>
            ))}
          </select>
          {categoryError ? (
            <div role="alert" className="space-y-2 text-xs text-destructive">
              <p>לא ניתן לטעון קטגוריות: {adminErrorMessage(categoryError)}</p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setCategoriesLoading(true);
                  setCategoriesReload((value) => value + 1);
                }}
              >
                ניסיון נוסף
              </Button>
            </div>
          ) : null}
        </div>
        {canonicalFormError && <p role="alert" className="text-sm text-destructive">{canonicalFormError}</p>}
        {canonicalNotice && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{canonicalNotice}</p>}
        <Button type="submit" disabled={canonicalBusy || categoriesLoading || !!categoryError}>
          {canonicalBusy ? <LoaderCircle className="animate-spin" /> : null}
          {selectedCanonical && !creatingCanonical ? "שמירת מוצר קנוני" : "יצירת מוצר קנוני"}
        </Button>
      </form>

      <section aria-label="בחירת מוצר קנוני ומוצרים מיובאים" className="space-y-4">
        <div className="grid min-w-0 gap-4 lg:grid-cols-2">
          <div className="min-w-0 rounded-xl border">
            <div className="space-y-3 border-b p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-semibold">מוצרים קנוניים</h2>
                <Button type="button" size="sm" variant="outline" onClick={startCanonicalCreate}>
                  יצירת מוצר קנוני
                </Button>
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute end-3 top-2.5 size-4 text-muted-foreground" aria-hidden />
                <Input
                  aria-label="חיפוש מוצרים קנוניים"
                  className="pe-9"
                  value={canonicalSearchInput}
                  onChange={(event) => setCanonicalSearchInput(event.target.value)}
                  placeholder="חיפוש לפי שם"
                  maxLength={200}
                />
              </div>
            </div>
            <div className="max-h-[32rem] min-h-48 space-y-2 overflow-auto p-3" aria-busy={canonicalLoading}>
              {canonicalLoading ? (
                <p role="status" className="flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground">
                  <LoaderCircle className="size-4 animate-spin" /> טוען מוצרים קנוניים…
                </p>
              ) : canonicalListError ? (
                <div role="alert" className="space-y-3 p-4 text-sm">
                  <p className="text-destructive">{adminErrorMessage(canonicalListError)}</p>
                  <Button size="sm" variant="outline" onClick={() => setCanonicalReload((value) => value + 1)}>
                    ניסיון נוסף
                  </Button>
                </div>
              ) : currentCanonicalData?.items.length ? (
                currentCanonicalData.items.map((product) => (
                  <button
                    key={product.id}
                    type="button"
                    aria-pressed={selectedCanonical?.id === product.id}
                    onClick={() => chooseCanonical(product)}
                    className={`w-full rounded-lg border p-3 text-start hover:bg-muted/50 ${
                      selectedCanonical?.id === product.id
                        ? "border-primary bg-primary/5"
                        : "border-border"
                    }`}
                  >
                    <span className="block font-medium">{product.names.he}</span>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {product.names.en} · {product.names.ru}
                    </span>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      קטגוריה: {product.categoryLabel ?? product.categoryId ?? "ללא קטגוריה"}
                    </span>
                    <bdi dir="ltr" className="mt-1 block truncate font-mono text-[10px] text-muted-foreground">
                      {product.id}
                    </bdi>
                  </button>
                ))
              ) : (
                <p className="p-8 text-center text-sm text-muted-foreground">
                  {canonicalQuery ? "לא נמצאו מוצרים התואמים לחיפוש." : "אין מוצרים קנוניים. אפשר ליצור מוצר חדש."}
                </p>
              )}
            </div>
            {currentCanonicalData && currentCanonicalData.totalPages > 1 && (
              <div className="flex items-center justify-between border-t px-4 py-3 text-sm">
                <span>עמוד {canonicalPage} מתוך {currentCanonicalData.totalPages}</span>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" disabled={canonicalPage <= 1} onClick={() => setCanonicalPage((page) => page - 1)}>
                    הקודם
                  </Button>
                  <Button size="sm" variant="outline" disabled={canonicalPage >= currentCanonicalData.totalPages} onClick={() => setCanonicalPage((page) => page + 1)}>
                    הבא
                  </Button>
                </div>
              </div>
            )}
          </div>

          <div className="min-w-0 rounded-xl border">
            <div className="space-y-3 border-b p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-semibold">מוצרים מיובאים</h2>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={unlinkedOnly}
                    onChange={(event) => setUnlinkedOnly(event.target.checked)}
                  />
                  לא מקושרים בלבד
                </label>
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute end-3 top-2.5 size-4 text-muted-foreground" aria-hidden />
                <Input
                  aria-label="חיפוש מוצרים מיובאים"
                  className="pe-9"
                  value={importSearchInput}
                  onChange={(event) => setImportSearchInput(event.target.value)}
                  placeholder="חיפוש לפי שם או ברקוד"
                  maxLength={200}
                />
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 border-b px-4 py-2 text-xs text-muted-foreground">
              <span>
                {currentImportData
                  ? `${currentImportData.total.toLocaleString("he-IL")} תוצאות · מיון לפי עדכון אחרון · ${selectedImports.size} נבחרו`
                  : ""}
              </span>
              <div className="flex gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={!currentImportData?.items.length}
                  onClick={toggleAllImports}
                >
                  בחירת העמוד
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={importLoading}
                  onClick={() => setImportReload((value) => value + 1)}
                  aria-label="רענון מוצרים מיובאים"
                >
                  <RefreshCw className={importLoading ? "animate-spin" : ""} />
                </Button>
              </div>
            </div>
            <div className="max-h-[29rem] min-h-48 space-y-2 overflow-auto p-3" aria-busy={importLoading}>
              {importLoading ? (
                <p role="status" className="flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground">
                  <LoaderCircle className="size-4 animate-spin" /> טוען מוצרים מיובאים…
                </p>
              ) : importListError ? (
                <div role="alert" className="space-y-3 p-4 text-sm">
                  <p className="text-destructive">{adminErrorMessage(importListError)}</p>
                  <Button size="sm" variant="outline" onClick={() => setImportReload((value) => value + 1)}>
                    ניסיון נוסף
                  </Button>
                </div>
              ) : currentImportData?.items.length ? (
                currentImportData.items.map((row) => {
                  const itemCode = rowText(row, "itemCode");
                  const effectiveName =
                    rowText(row, "effectiveName") || rowText(row, "itemName");
                  const revision = rowText(row, "revision");
                  const canSelect = /^[a-f0-9]{64}$/.test(revision);
                  return (
                    <label key={itemCode} className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 hover:bg-muted/40">
                      <input
                        type="checkbox"
                        className="mt-1 size-4 accent-primary"
                        checked={selectedImports.has(itemCode)}
                        onChange={() => toggleImport(row)}
                        disabled={!canSelect || (!selectedImports.has(itemCode) && selectedImports.size >= 100)}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{effectiveName || "ללא שם"}</span>
                        <bdi dir="ltr" className="block text-xs text-muted-foreground">{itemCode}</bdi>
                        <span className="mt-1 block text-xs text-muted-foreground">
                          {rowText(row, "canonicalProductId")
                            ? `מקושר למוצר קנוני ${rowText(row, "canonicalProductId")}`
                            : "לא מקושר"}
                          {rowText(row, "categoryLabel")
                            ? ` · ${rowText(row, "categoryLabel")}`
                            : ""}
                        </span>
                        {!canSelect && (
                          <span className="mt-1 block text-xs text-destructive">
                            חסרה גרסת רשומה; יש לרענן לפני בחירה.
                          </span>
                        )}
                      </span>
                    </label>
                  );
                })
              ) : (
                <p className="p-8 text-center text-sm text-muted-foreground">
                  {importQuery ? "לא נמצאו מוצרים התואמים לחיפוש." : "אין מוצרים מיובאים להצגה."}
                </p>
              )}
            </div>
            {currentImportData && currentImportData.totalPages > 1 && (
              <div className="flex items-center justify-between border-t px-4 py-3 text-sm">
                <span>עמוד {importPage} מתוך {currentImportData.totalPages}</span>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" disabled={importPage <= 1} onClick={() => setImportPage((page) => page - 1)}>
                    הקודם
                  </Button>
                  <Button size="sm" variant="outline" disabled={importPage >= currentImportData.totalPages} onClick={() => setImportPage((page) => page + 1)}>
                    הבא
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/20 p-4">
          <p className="text-sm text-muted-foreground">
            {selectedCanonical
              ? `${selectedImports.size} מוצרים מיובאים נבחרו בעמוד הנוכחי`
              : "יש לבחור מוצר קנוני לפני שמירת קישורים."}
          </p>
          <Button type="button" disabled={!selectedCanonical || !selectedImports.size || linkBusy} onClick={() => void saveLinks()}>
            {linkBusy ? <LoaderCircle className="animate-spin" /> : <Link2 />}
            שמירת קישורים
          </Button>
        </div>
        {linkError && <p role="alert" className="rounded-lg border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">{linkError}</p>}
        {linkResults.length > 0 && (
          <div role="status" className="space-y-2 rounded-lg border p-4">
            <h3 className="font-semibold">תוצאות הקישור</h3>
            <ul className="space-y-1 text-sm">
              {linkResults.map((item, index) => (
                <li key={`${item.itemCode}-${index}`}>
                  <bdi dir="ltr">{item.itemCode}</bdi>: {productOutcomeText(item.status)}
                  {item.message ? ` — ${item.message}` : ""}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="space-y-3 rounded-xl border" aria-labelledby="existing-links-title">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b p-4">
          <div>
            <h2 id="existing-links-title" className="font-semibold">קישורים קיימים</h2>
            <p className="text-xs text-muted-foreground">
              {selectedCanonical
                ? `המוצרים המקושרים ל-${selectedCanonical.names.he}`
                : "בחרו מוצר קנוני כדי לצפות בקישורים שלו."}
            </p>
          </div>
          {selectedCanonical && (
            <Button size="sm" variant="outline" disabled={linksLoading} onClick={() => setLinksReload((value) => value + 1)}>
              <RefreshCw className={linksLoading ? "animate-spin" : ""} /> רענון
            </Button>
          )}
        </div>
        {!selectedCanonical ? (
          <p className="p-8 text-center text-sm text-muted-foreground">לא נבחר מוצר קנוני.</p>
        ) : linksLoading ? (
          <p role="status" className="flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin" /> טוען קישורים…
          </p>
        ) : currentLinksError ? (
          <div role="alert" className="space-y-3 p-4 text-sm">
            <p className="text-destructive">{adminErrorMessage(currentLinksError)}</p>
            <Button size="sm" variant="outline" onClick={() => setLinksReload((value) => value + 1)}>ניסיון נוסף</Button>
          </div>
        ) : currentLinks?.items.length ? (
          <>
            <ul className="divide-y">
              {currentLinks.items.map((row, index) => {
                const itemCode = rowText(row, "itemCode");
                return (
                  <li key={`${itemCode}-${index}`} className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <div className="min-w-0">
                      <p className="font-medium">{rowText(row, "effectiveName") || rowText(row, "itemName") || "מוצר מיובא"}</p>
                      <bdi dir="ltr" className="text-xs text-muted-foreground">{itemCode}</bdi>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!itemCode || unlinking === itemCode}
                      onClick={() => void removeLink(itemCode)}
                    >
                      {unlinking === itemCode ? <LoaderCircle className="animate-spin" /> : <Unlink />}
                      ניתוק קישור
                    </Button>
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 text-sm">
              <span>{currentLinks.total.toLocaleString("he-IL")} קישורים · עמוד {linksPage} מתוך {Math.max(1, Math.ceil(currentLinks.total / currentLinks.limit))}</span>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={linksPage <= 1} onClick={() => setLinksPage((page) => page - 1)}>הקודם</Button>
                <Button size="sm" variant="outline" disabled={linksPage >= Math.max(1, Math.ceil(currentLinks.total / currentLinks.limit))} onClick={() => setLinksPage((page) => page + 1)}>הבא</Button>
              </div>
            </div>
          </>
        ) : (
          <p className="p-8 text-center text-sm text-muted-foreground">אין מוצרים מקושרים למוצר הקנוני שנבחר.</p>
        )}
        {linksError && <p role="alert" className="mx-4 mb-4 rounded-lg border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">{linksError}</p>}
      </section>
    </div>
  );
}
