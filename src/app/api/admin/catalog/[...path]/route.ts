import { forwardAdminCatalog } from "@/lib/admin-catalog-proxy";

type Context = { params: Promise<{ path: string[] }> };

async function forward(request: Request, { params }: Context) {
  const { path } = await params;
  return forwardAdminCatalog(request, path);
}

export const GET = forward;
export const POST = forward;
export const PATCH = forward;
export const DELETE = forward;
