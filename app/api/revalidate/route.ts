import { createHash, timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";
import { config, SITE_TAG } from "@/lib/config";

const digest = (s: string) => createHash("sha256").update(s).digest();

/** Called by the WordPress plugin when content changes in WordPress. */
export async function POST(request: Request) {
  const given = request.headers.get("x-headlessnext-secret") ?? "";
  if (!timingSafeEqual(digest(given), digest(config.secret))) {
    return Response.json({ revalidated: false }, { status: 401 });
  }
  // One edit can change menus, archives and related items, so every page is refreshed.
  revalidateTag(SITE_TAG, { expire: 0 });
  return Response.json({ revalidated: true });
}
