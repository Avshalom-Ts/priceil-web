import "server-only";
import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/admin-auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const noStore = { "Cache-Control": "no-store" };

function problem(status: number, message: string) {
  return NextResponse.json(
    {
      success: false,
      statusCode: status,
      message,
      timestamp: new Date().toISOString(),
    },
    { status, headers: noStore },
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function readBody(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Missing request body");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 1024 * 1024) {
        await reader.cancel();
        throw new Error("Request body is too large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
}

function isSafeSegment(segment: string): boolean {
  return (
    segment.length > 0 &&
    segment.length <= 255 &&
    segment !== "." &&
    segment !== ".." &&
    ![...segment].some(
      (char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127,
    )
  );
}

function supportedMethod(segments: string[], method: string): boolean {
  if (segments.length === 1 && segments[0] === "canonical-products")
    return method === "GET" || method === "POST";
  if (
    segments.length === 2 &&
    segments[0] === "canonical-products" &&
    /^[a-f\d-]{36}$/i.test(segments[1])
  )
    return ["GET", "PATCH", "DELETE"].includes(method);
  if (
    segments.length === 3 &&
    segments[0] === "canonical-products" &&
    /^[a-f\d-]{36}$/i.test(segments[1]) &&
    segments[2] === "links"
  )
    return method === "GET" || method === "POST";
  if (
    segments.length === 4 &&
    segments[0] === "canonical-products" &&
    /^[a-f\d-]{36}$/i.test(segments[1]) &&
    segments[2] === "links" &&
    /^\d{1,64}$/.test(segments[3])
  )
    return method === "DELETE";
  if (
    segments.length === 2 &&
    segments[0] === "database" &&
    segments[1] === "categories"
  )
    return method === "GET" || method === "POST";
  if (
    segments.length === 3 &&
    segments[0] === "database" &&
    segments[1] === "categories" &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(segments[2])
  )
    return ["PATCH", "DELETE"].includes(method);
  if (
    segments.length === 3 &&
    segments[0] === "database" &&
    segments[1] === "products" &&
    segments[2] === "category-assignments"
  )
    return method === "POST";
  return false;
}

function validQuery(
  segments: string[],
  params: URLSearchParams,
): boolean {
  const isProductsList =
    segments.length === 1 && segments[0] === "canonical-products";
  const isLinksList =
    segments.length === 3 && segments[2] === "links";
  const allowed = isProductsList
    ? ["q", "page", "limit", "categoryId"]
    : isLinksList
      ? ["page", "limit"]
      : [];
  for (const [key, value] of params) {
    if (
      !allowed.includes(key) ||
      params.getAll(key).length !== 1 ||
      (key === "q" && value.length > 200) ||
      (key === "page" &&
        (!/^[1-9]\d*$/.test(value) || Number(value) > 1_000_000)) ||
      (key === "limit" && !["25", "50", "75", "100"].includes(value)) ||
      (key === "categoryId" &&
        !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value))
    )
      return false;
  }
  return true;
}

export async function forwardAdminCatalog(
  request: Request,
  segments: string[],
): Promise<Response> {
  let auth: Awaited<ReturnType<typeof requireAdminApi>>;
  try {
    auth = await requireAdminApi();
  } catch {
    return problem(503, "לא ניתן לאמת הרשאות מנהל כרגע");
  }
  if (!auth.ok) {
    return problem(
      auth.response.status,
      auth.response.status === 401
        ? "יש להתחבר מחדש"
        : auth.response.status === 403
          ? "נדרשת הרשאת מנהל"
          : "לא ניתן לאמת הרשאות מנהל כרגע",
    );
  }
  if (auth.data.role !== "admin" && auth.data.role !== "super_admin")
    return problem(403, "נדרשת הרשאת מנהל");
  if (!segments.every(isSafeSegment) || !supportedMethod(segments, request.method))
    return problem(404, "נתיב ניהול קטלוג לא קיים");

  const incoming = new URL(request.url);
  if (
    (request.method === "GET" &&
      !validQuery(segments, incoming.searchParams)) ||
    (request.method !== "GET" && incoming.search)
  )
    return problem(400, "פרמטר חיפוש לא תקין");

  const mutation = request.method !== "GET";

  let upstream: URL;
  try {
    const target =
      process.env.ADMIN_API_TARGET ||
      process.env.API_PROXY_TARGET ||
      process.env.NEXT_PUBLIC_API_URL;
    if (!target) throw new Error("Missing API target");
    upstream = new URL(target);
    if (
      !["http:", "https:"].includes(upstream.protocol) ||
      upstream.username ||
      upstream.password ||
      upstream.search ||
      upstream.hash ||
      upstream.pathname !== "/" ||
      upstream.origin === incoming.origin
    )
      throw new Error("Invalid API target");
    upstream.pathname = `/admin/${segments.map(encodeURIComponent).join("/")}`;
  } catch {
    return problem(503, "יש להגדיר כתובת ישירה לשרת ה-API בהגדרות השרת");
  }

  let body: string | undefined;
  if (mutation) {
    let expectedOrigin: string;
    try {
      expectedOrigin = new URL(process.env.ADMIN_WEB_ORIGIN || incoming.origin)
        .origin;
    } catch {
      return problem(503, "כתובת האתר אינה מוגדרת כראוי");
    }
    if (
      request.headers.get("origin") !== expectedOrigin ||
      request.headers.get("sec-fetch-site") === "cross-site"
    )
      return problem(403, "מקור הבקשה אינו מאושר");
    if (
      request.headers.get("content-type")?.split(";")[0].trim() !==
      "application/json"
    )
      return problem(415, "נדרש גוף בקשה מסוג JSON");
    try {
      const parsed = await readBody(request);
      if (!isRecord(parsed)) throw new Error("Invalid request body");
      body = JSON.stringify(parsed);
    } catch {
      return problem(400, "גוף הבקשה אינו תקין או גדול מדי");
    }
  }

  let accessToken: string;
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { session },
      error,
    } = await supabase.auth.getSession();
    if (error || !session?.access_token) return problem(401, "יש להתחבר מחדש");
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser(session.access_token);
    if (userError || !user || user.id !== auth.data.user.id)
      return problem(401, "יש להתחבר מחדש");
    accessToken = session.access_token;
  } catch {
    return problem(503, "לא ניתן לאמת את ההתחברות כרגע");
  }

  upstream.search = incoming.search;
  try {
    const response = await fetch(upstream, {
      method: request.method,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    const result: unknown = await response.json();
    if (!isRecord(result)) return problem(502, "תשובה לא תקינה משרת ה-API");
    if (!response.ok) {
      const fieldErrors = isRecord(result.fieldErrors)
        ? Object.fromEntries(
            Object.entries(result.fieldErrors).filter(
              (entry): entry is [string, string] =>
                typeof entry[1] === "string",
            ),
          )
        : undefined;
      return NextResponse.json(
        {
          success: false,
          statusCode: response.status,
          timestamp: new Date().toISOString(),
          message:
            typeof result.message === "string"
              ? result.message
              : "הבקשה לשרת ה-API נכשלה",
          ...(fieldErrors ? { fieldErrors } : {}),
        },
        {
          status: response.status,
          headers: {
            ...noStore,
            ...(response.headers.has("Retry-After")
              ? { "Retry-After": response.headers.get("Retry-After")! }
              : {}),
          },
        },
      );
    }
    if (result.success !== true || !("data" in result))
      return problem(502, "תשובה לא תקינה משרת ה-API");
    return NextResponse.json(result, { headers: noStore });
  } catch {
    return problem(502, "לא ניתן להגיע לשרת ה-API כרגע. יש לנסות שוב.");
  }
}
