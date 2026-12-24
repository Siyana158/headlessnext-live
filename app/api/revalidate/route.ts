import { createHash, timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";
import { config, SITE_TAG } from "@/lib/config";
import { version } from "@/package.json";

const digest = (s: string) => createHash("sha256").update(s).digest();

const isPlugin = (request: Request) =>
  timingSafeEqual(digest(request.headers.get("x-headlessnext-secret") ?? ""), digest(config.secret));

/** Tells the WordPress plugin which version is online. */
export async function GET(request: Request) {
  return isPlugin(request)
    ? Response.json({ version }, { headers: { "Cache-Control": "no-store" } })
    : Response.json({}, { status: 401 });
}

/** Called by the WordPress plugin when content changes in WordPress. */
export async function POST(request: Request) {
  if (!isPlugin(request)) {
    return Response.json({ revalidated: false }, { status: 401 });
  }
  // One edit can change menus, archives and related items, so every page is refreshed.
  revalidateTag(SITE_TAG, { expire: 0 });
  return Response.json({ revalidated: true });
}
