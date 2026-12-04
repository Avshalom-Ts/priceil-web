"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ArrowLeftRight,
  LoaderCircle,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import {
  AdminApiError,
  assignCanonicalProductsToCategory,
  createCatalogCategory,
  deleteCatalogCategory,
  getCanonicalProducts,
  getCatalogCategories,
  updateCatalogCategory,
} from "@/lib/api";
import type {
  CanonicalProduct,
  CatalogCategory,
} from "@/lib/api";
import { adminErrorMessage } from "@/lib/admin-database";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const blankLabels = { he: "", en: "", ru: "" };
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function suggestedCategoryId(label: string): string {
  return label
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64)
    .replace(/-+$/g, "");
}

function categoryMutationError(
  error: unknown,
  operation: "create" | "update" | "delete",
): string {
  if (error instanceof AdminApiError && Object.keys(error.fieldErrors).length)
    return Object.entries(error.fieldErrors)
      .map(([field, message]) => `${field}: ${message}`)
      .join(" · ");
  if (error instanceof AdminApiError && error.status === 409) {
    if (operation === "create")
      return "מזהה הקטגוריה כבר קיים. יש לבחור מזהה אחר ולנסות שוב.";
    if (operation === "delete")
      return "לא ניתן למחוק קטגוריה המשויכת למוצרים. יש לשייך מחדש או להסיר את הקטגוריה מהמוצרים.";
    return "הקטגוריה השתנתה מאז שנטענה. יש לרענן את הקטגוריות ולבדוק את הפרטים לפני ניסיון חוזר.";
  }
  return adminErrorMessage(error);
}

function outcomeText(status: string): string {
  switch (status) {
    case "updated":
      return "עודכן";
    case "unchanged":
      return "כבר משויך לקטגוריה";
    case "conflict":
      return "הרשומה השתנתה מאז שהוצגה. יש לרענן ולבדוק שוב.";
    case "not_found":
      return "המוצר לא נמצא עוד.";
    default:
      return status;
  }
}

export function CategoryAssignmentWorkspace() {
  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoriesError, setCategoriesError] = useState<unknown>(null);
  const [categoryReload, setCategoryReload] = useState(0);
  const [categorySearch, setCategorySearch] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(
    null,
  );
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(
    null,
  );
  const [categoryId, setCategoryId] = useState("");
  const [idTouched, setIdTouched] = useState(false);
  const [labels, setLabels] = useState(blankLabels);
  const [categoryBusy, setCategoryBusy] = useState(false);
  const [categoryError, setCategoryError] = useState("");
  const [categoryNotice, setCategoryNotice] = useState("");

  const [productSearchInput, setProductSearchInput] = useState("");
  const [productQuery, setProductQuery] = useState("");
  const [productPage, setProductPage] = useState(1);
  const [productsReload, setProductsReload] = useState(0);
  const [productResult, setProductResult] = useState<{
    key: string;
    data?: { items: CanonicalProduct[]; total: number; totalPages: number };
    error?: unknown;
  }>({ key: "" });
  const [selectedProducts, setSelectedProducts] = useState<
    Map<string, number>
  >(() => new Map());
  const [assignBusy, setAssignBusy] = useState(false);
  const [assignmentResults, setAssignmentResults] = useState<
    Array<{ id: string; status: string; message?: string }>
  >([]);
  const [assignmentError, setAssignmentError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setCategoriesLoading(true);
    setCategoriesError(null);
    getCatalogCategories(controller.signal)
      .then(({ items }) => {
        if (controller.signal.aborted) return;
        setCategories(items);
        setSelectedCategoryId((current) =>
          current && items.some((item) => item.id === current)
            ? current
            : null,
        );
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setCategoriesError(error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setCategoriesLoading(false);
      });
    return () => controller.abort();
  }, [categoryReload]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const nextQuery = productSearchInput.trim();
      if (nextQuery !== productQuery) {
        setProductQuery(nextQuery);
        setProductPage(1);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [productSearchInput, productQuery]);

  useEffect(() => {
    setSelectedProducts(new Map());
    setAssignmentResults([]);
    setAssignmentError("");
  }, [productSearchInput, productPage, selectedCategoryId]);

  const productKey = JSON.stringify([
    productQuery,
    productPage,
    productsReload,
  ]);
  useEffect(() => {
    const controller = new AbortController();
    getCanonicalProducts(
      { q: productQuery, page: productPage, limit: 100 },
      controller.signal,
    )
      .then((data) => {
        if (!controller.signal.aborted)
          setProductResult({
            key: productKey,
            data: {
              ...data,
              totalPages: Math.max(1, Math.ceil(data.total / data.limit)),
            },
          });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setProductResult({ key: productKey, error });
      });
    return () => controller.abort();
  }, [productQuery, productPage, productsReload, productKey]);

  const visibleCategories = useMemo(() => {
    const query = categorySearch.trim().toLocaleLowerCase();
    if (!query) return categories;
    return categories.filter((category) =>
      [
        category.id,
        category.labels.he,
        category.labels.en,
        category.labels.ru,
      ].some((value) => value.toLocaleLowerCase().includes(query)),
    );
  }, [categories, categorySearch]);

  const currentProductData =
    productResult.key === productKey ? productResult.data : undefined;
  const productError =
    productResult.key === productKey ? productResult.error : undefined;
  const productLoading =
    productSearchInput.trim() !== productQuery || !currentProductData && !productError;
  const selectedCategory = categories.find(
    (category) => category.id === selectedCategoryId,
  );

  function startCreateCategory() {
      setSelectedCategoryId(null);
    setEditingCategoryId(null);
    setCategoryId("");
    setIdTouched(false);
    setLabels(blankLabels);
    setCategoryError("");
    setCategoryNotice("");
  }

  function selectCategory(category: CatalogCategory) {
    setSelectedCategoryId(category.id);
    setEditingCategoryId(category.id);
    setCategoryId(category.id);
    setIdTouched(true);
    setLabels(category.labels);
    setCategoryError("");
    setCategoryNotice("");
  }

  function editEnglishLabel(value: string) {
    setLabels((current) => ({ ...current, en: value }));
    if (!editingCategoryId && !idTouched)
      setCategoryId(suggestedCategoryId(value));
  }

  async function saveCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCategoryError("");
    setCategoryNotice("");
    const normalized = {
      he: labels.he.trim(),
      en: labels.en.trim(),
      ru: labels.ru.trim(),
    };
    if (Object.values(normalized).some((value) => !value || value.length > 255)) {
      setCategoryError("יש למלא את שלוש התוויות, עד 255 תווים לכל שפה.");
      return;
    }
    if (
      !editingCategoryId &&
      (!slugPattern.test(categoryId) ||
        categoryId.length > 64 ||
        categoryId === "uncategorized")
    ) {
      setCategoryError(
        "המזהה חייב להכיל אותיות לטיניות קטנות, ספרות ומקפים בודדים; uncategorized שמור.",
      );
      return;
    }
    if (
      !editingCategoryId &&
      categories.some((category) => category.id === categoryId)
    ) {
      setCategoryError("המזהה הזה כבר קיים. יש לבחור מזהה אחר.");
      return;
    }

    setCategoryBusy(true);
    try {
      if (editingCategoryId) {
        const category = categories.find(
          (item) => item.id === editingCategoryId,
        );
        if (!category) throw new Error("הקטגוריה שנבחרה אינה זמינה עוד.");
        const result = await updateCatalogCategory(
          editingCategoryId,
          category.revision,
          normalized,
        );
        const updated = { ...result.item, revision: result.revision };
        setCategories((current) =>
          current.map((item) => (item.id === updated.id ? updated : item)),
        );
        setCategoryNotice("הקטגוריה עודכנה בהצלחה.");
      } else {
        const result = await createCatalogCategory({
          id: categoryId,
          labels: normalized,
        });
        const created = { ...result.item, revision: result.revision };
        setCategories((current) => [...current, created]);
        setSelectedCategoryId(created.id);
        setEditingCategoryId(created.id);
        setCategoryId(created.id);
        setIdTouched(true);
        setLabels(created.labels);
        setCategoryNotice("הקטגוריה נוצרה בהצלחה.");
      }
    } catch (error) {
      setCategoryError(
        categoryMutationError(error, editingCategoryId ? "update" : "create"),
      );
    } finally {
      setCategoryBusy(false);
    }
  }

  async function removeCategory() {
    if (!editingCategoryId) return;
    const category = categories.find(
      (item) => item.id === editingCategoryId,
    );
    if (!category) return;
    if (
      !window.confirm(
        `למחוק את הקטגוריה "${category.labels.he}" (${category.id})? לא ניתן למחוק קטגוריה המשויכת למוצרים.`,
      )
    )
      return;
    setCategoryBusy(true);
    setCategoryError("");
    setCategoryNotice("");
    try {
      await deleteCatalogCategory(category.id, category.revision);
      setCategories((current) =>
        current.filter((item) => item.id !== category.id),
      );
      setSelectedCategoryId(null);
      startCreateCategory();
      setCategoryNotice("הקטגוריה נמחקה בהצלחה.");
    } catch (error) {
      setCategoryError(categoryMutationError(error, "delete"));
    } finally {
      setCategoryBusy(false);
    }
  }

  function toggleProduct(product: CanonicalProduct) {
    setSelectedProducts((current) => {
      const next = new Map(current);
      if (next.has(product.id)) next.delete(product.id);
      else if (next.size < 100) next.set(product.id, product.version);
      return next;
    });
  }

  async function saveAssignments() {
    if (!selectedCategory || selectedProducts.size === 0 || assignBusy) return;
    setAssignBusy(true);
    setAssignmentError("");
    setAssignmentResults([]);
    try {
      const result = await assignCanonicalProductsToCategory(
        selectedCategory.id,
        [...selectedProducts].map(([canonicalProductId, version]) => ({
          canonicalProductId,
          version,
        })),
      );
      const completed = new Set(
        result.results
          .filter((item) => item.status === "updated" || item.status === "unchanged")
          .map((item) => item.canonicalProductId)
          .filter((id): id is string => !!id),
      );
      setSelectedProducts((current) => {
        const next = new Map(current);
        completed.forEach((id) => next.delete(id));
        return next;
      });
      setAssignmentResults(
        result.results.map((item, index) => ({
          id: item.canonicalProductId ?? `result-${index}`,
          status: item.status,
          message: item.message,
        })),
      );
      if (completed.size === selectedProducts.size) {
        setProductSearchInput("");
        setProductQuery("");
        setProductPage(1);
      }
      setProductsReload((value) => value + 1);
    } catch (error) {
      setAssignmentError(adminErrorMessage(error));
    } finally {
      setAssignBusy(false);
    }
  }

  function toggleAllOnPage() {
    const items = currentProductData?.items ?? [];
    if (!items.length) return;
    const allSelected = items.every((product) =>
      selectedProducts.has(product.id),
    );
    setSelectedProducts((current) => {
      const next = new Map(current);
      if (allSelected) items.forEach((product) => next.delete(product.id));
      else
        items.forEach((product) => {
          if (next.size < 100) next.set(product.id, product.version);
        });
      return next;
    });
  }

  return (
    <div className="min-w-0 space-y-6">
      <header className="space-y-3">
        <div>
          <h1 className="text-2xl font-bold">שיוך מוצרים לקטגוריות</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            בחרו קטגוריה אחת ומספר מוצרים קנוניים לשיוך. השמות והנתונים המיובאים אינם משתנים.
          </p>
        </div>
        <nav className="flex flex-wrap gap-2" aria-label="כלי קטלוג">
          <Button asChild size="sm" variant="outline">
            <Link href="/admin/catalog/links">קישור מוצרים מיובאים</Link>
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link href="/admin/database">ניהול נתוני קטלוג</Link>
          </Button>
        </nav>
      </header>

      <section className="space-y-4 rounded-xl border p-4 sm:p-5" aria-labelledby="category-editor-title">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="category-editor-title" className="text-lg font-semibold">
              {editingCategoryId ? "עריכת קטגוריה" : "יצירת קטגוריה"}
            </h2>
            <p className="text-sm text-muted-foreground">
              יש לספק תרגומים מאושרים בעברית, באנגלית וברוסית. לא מתבצע תרגום אוטומטי.
            </p>
          </div>
          {editingCategoryId && (
            <Button type="button" variant="outline" onClick={startCreateCategory}>
              קטגוריה חדשה
            </Button>
          )}
        </div>
        <form className="space-y-4" onSubmit={(event) => void saveCategory(event)}>
          <div className="grid gap-3 md:grid-cols-3">
            {([
              ["he", "שם בעברית"],
              ["en", "שם באנגלית"],
              ["ru", "שם ברוסית"],
            ] as const).map(([key, title]) => (
              <div key={key} className="space-y-1.5">
                <label htmlFor={`category-${key}`} className="text-sm font-medium">
                  {title}
                </label>
                <Input
                  id={`category-${key}`}
                  dir={key === "he" ? "rtl" : "auto"}
                  value={labels[key]}
                  maxLength={255}
                  required
                  onChange={(event) =>
                    key === "en"
                      ? editEnglishLabel(event.target.value)
                      : setLabels((current) => ({
                          ...current,
                          [key]: event.target.value,
                        }))
                  }
                />
              </div>
            ))}
          </div>
          <div className="max-w-xl space-y-1.5">
            <label htmlFor="category-id" className="text-sm font-medium">
              מזהה קטגוריה
            </label>
            <Input
              id="category-id"
              dir="ltr"
              value={categoryId}
              maxLength={64}
              readOnly={!!editingCategoryId}
              required={!editingCategoryId}
              aria-describedby="category-id-hint"
              onChange={(event) => {
                setIdTouched(true);
                setCategoryId(event.target.value);
              }}
            />
            <p id="category-id-hint" className="text-xs text-muted-foreground">
              {editingCategoryId
                ? "מזהה הקטגוריה קבוע ואינו ניתן לשינוי."
                : "הוצע לפי השם באנגלית; אפשר לערוך לפני השמירה. אותיות לטיניות קטנות, ספרות ומקפים בלבד. עד 64 תווים; uncategorized שמור."}
            </p>
          </div>
          {categoryError && (
            <p role="alert" className="text-sm text-destructive">
              {categoryError}
            </p>
          )}
          {categoryNotice && (
            <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">
              {categoryNotice}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={categoryBusy}>
              {categoryBusy ? <LoaderCircle className="animate-spin" /> : null}
              {editingCategoryId ? "שמירת שינויים" : "יצירת קטגוריה"}
            </Button>
            {editingCategoryId && (
              <Button
                type="button"
                variant="destructive"
                disabled={categoryBusy}
                onClick={() => void removeCategory()}
              >
                <Trash2 />
                מחיקת קטגוריה
              </Button>
            )}
          </div>
        </form>
      </section>

      <section aria-label="שיוך קטגוריה למוצרים" className="space-y-4">
        <div className="grid min-w-0 gap-4 lg:grid-cols-2">
          <div className="min-w-0 rounded-xl border">
            <div className="space-y-3 border-b p-4">
              <h2 className="font-semibold">קטגוריות</h2>
              <div className="relative">
                <Search className="pointer-events-none absolute end-3 top-2.5 size-4 text-muted-foreground" aria-hidden />
                <Input
                  aria-label="חיפוש קטגוריות"
                  className="pe-9"
                  value={categorySearch}
                  onChange={(event) => setCategorySearch(event.target.value)}
                  placeholder="חיפוש לפי שם או מזהה"
                  maxLength={100}
                />
              </div>
            </div>
            <div className="max-h-[34rem] space-y-2 overflow-auto p-3" aria-busy={categoriesLoading}>
              {categoriesLoading ? (
                <p role="status" className="flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground">
                  <LoaderCircle className="size-4 animate-spin" /> טוען קטגוריות…
                </p>
              ) : categoriesError ? (
                <div role="alert" className="space-y-3 p-4 text-sm">
                  <p className="text-destructive">{adminErrorMessage(categoriesError)}</p>
                  <Button size="sm" variant="outline" onClick={() => setCategoryReload((value) => value + 1)}>
                    <RefreshCw /> ניסיון נוסף
                  </Button>
                </div>
              ) : visibleCategories.length ? (
                visibleCategories.map((category) => (
                  <button
                    key={category.id}
                    type="button"
                    aria-pressed={selectedCategoryId === category.id}
                    onClick={() => selectCategory(category)}
                    className={`w-full rounded-lg border p-3 text-start transition-colors hover:bg-muted/50 ${
                      selectedCategoryId === category.id
                        ? "border-primary bg-primary/5"
                        : "border-border"
                    }`}
                  >
                    <span className="block font-medium">{category.labels.he}</span>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {category.labels.en} · {category.labels.ru}
                    </span>
                    <bdi dir="ltr" className="mt-1 block font-mono text-xs text-muted-foreground">
                      {category.id}
                    </bdi>
                  </button>
                ))
              ) : (
                <p className="p-8 text-center text-sm text-muted-foreground">
                  {categories.length ? "לא נמצאו קטגוריות לחיפוש." : "עדיין אין קטגוריות. צרו קטגוריה באזור שמעל."}
                </p>
              )}
            </div>
          </div>

          <div className="min-w-0 rounded-xl border">
            <div className="space-y-3 border-b p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-semibold">מוצרים קנוניים</h2>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!currentProductData?.items.length}
                  onClick={toggleAllOnPage}
                >
                  בחירת העמוד
                </Button>
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute end-3 top-2.5 size-4 text-muted-foreground" aria-hidden />
                <Input
                  aria-label="חיפוש מוצרים קנוניים"
                  className="pe-9"
                  value={productSearchInput}
                  onChange={(event) => setProductSearchInput(event.target.value)}
                  placeholder="חיפוש לפי שם"
                  maxLength={200}
                />
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 border-b px-4 py-2 text-xs text-muted-foreground">
              <span>{currentProductData ? `${currentProductData.total.toLocaleString("he-IL")} תוצאות` : ""}</span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={productLoading}
                onClick={() => setProductsReload((value) => value + 1)}
              >
                <RefreshCw className={productLoading ? "animate-spin" : ""} />
                רענון
              </Button>
            </div>
            <div className="max-h-[29rem] min-h-48 space-y-2 overflow-auto p-3" aria-busy={productLoading}>
              {productLoading ? (
                <p role="status" className="flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground">
                  <LoaderCircle className="size-4 animate-spin" /> טוען מוצרים…
                </p>
              ) : productError ? (
                <div role="alert" className="space-y-3 p-4 text-sm">
                  <p className="text-destructive">{adminErrorMessage(productError)}</p>
                  <Button size="sm" variant="outline" onClick={() => setProductsReload((value) => value + 1)}>
                    ניסיון נוסף
                  </Button>
                </div>
              ) : currentProductData?.items.length ? (
                currentProductData.items.map((product) => (
                  <label key={product.id} className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 hover:bg-muted/40">
                    <input
                      type="checkbox"
                      className="mt-1 size-4 accent-primary"
                      checked={selectedProducts.has(product.id)}
                      onChange={() => toggleProduct(product)}
                      disabled={!selectedProducts.has(product.id) && selectedProducts.size >= 100}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{product.names.he}</span>
                      <span className="block text-xs text-muted-foreground">
                        {product.names.en} · {product.names.ru}
                      </span>
                      <span className="mt-1 block text-xs text-muted-foreground">
                        קטגוריה: {product.categoryLabel ?? product.categoryId ?? "ללא קטגוריה"}
                      </span>
                    </span>
                  </label>
                ))
              ) : (
                <p className="p-8 text-center text-sm text-muted-foreground">
                  {productQuery ? "לא נמצאו מוצרים התואמים לחיפוש." : "אין מוצרים קנוניים להצגה."}
                </p>
              )}
            </div>
            {!!currentProductData && currentProductData.totalPages > 1 && (
              <div className="flex items-center justify-between border-t px-4 py-3 text-sm">
                <span>עמוד {productPage} מתוך {currentProductData.totalPages}</span>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={productPage <= 1}
                    onClick={() => setProductPage((page) => page - 1)}
                  >
                    הקודם
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={productPage >= currentProductData.totalPages}
                    onClick={() => setProductPage((page) => page + 1)}
                  >
                    הבא
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/20 p-4">
          <p className="text-sm text-muted-foreground">
            {selectedCategory
              ? `קטגוריה: ${selectedCategory.labels.he} · ${selectedProducts.size} מוצרים נבחרו בעמוד הנוכחי`
              : "יש לבחור קטגוריה לפני השמירה."}
          </p>
          <Button
            type="button"
            disabled={!selectedCategory || selectedProducts.size === 0 || assignBusy}
            onClick={() => void saveAssignments()}
          >
            {assignBusy ? <LoaderCircle className="animate-spin" /> : <ArrowLeftRight />}
            שמירת השיוכים
          </Button>
        </div>
        {assignmentError && (
          <p role="alert" className="rounded-lg border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">
            {assignmentError}
          </p>
        )}
        {assignmentResults.length > 0 && (
          <div role="status" className="space-y-2 rounded-lg border p-4">
            <h3 className="font-semibold">תוצאות השיוך</h3>
            <ul className="space-y-1 text-sm">
              {assignmentResults.map((item, index) => (
                <li key={`${item.id}-${index}`}>
                  <bdi dir="ltr">{item.id}</bdi>: {outcomeText(item.status)}
                  {item.message ? ` — ${item.message}` : ""}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
