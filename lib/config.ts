const list = (name: string) => (process.env[name] ?? "").split(",").map((s) => s.trim()).filter(Boolean);

/** The one value copied from the WordPress plugin: the site's address and a shared secret. */
export function readKey(key: string): { url: string; secret: string } | null {
  try {
    const { url, secret } = JSON.parse(Buffer.from(key.trim(), "base64url").toString("utf8"));
    return /^https?:\/\//.test(url) && typeof secret === "string" && secret.length >= 16 ? { url, secret } : null;
  } catch {
    return null;
  }
}

export class NotConnected extends Error {}

function connection() {
  const fromKey = readKey(process.env.HEADLESSNEXT_KEY ?? "");
  const url = fromKey?.url ?? process.env.WP_URL;
  const secret = fromKey?.secret ?? process.env.REVALIDATE_SECRET;
  if (!url || !secret) throw new NotConnected("Set HEADLESSNEXT_KEY to the key shown by the WordPress plugin.");
  return { url: url.replace(/\/$/, ""), secret };
}

export const config = {
  get wpUrl() { return connection().url; },
  get secret() { return connection().secret; },
  /** The main address of the live site, when it is known without looking at a request. */
  get liveUrl() {
    const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
    return (process.env.PUBLIC_URL || (host ? `https://${host}` : "")).replace(/\/$/, "");
  },
  /** Oldest cached page a visitor may see. Keep it well under 12 hours so forms keep working. */
  get maxPageAge() { return Number(process.env.MAX_PAGE_AGE_SECONDS) || 6 * 3600; },
  /** Extra paths and cookies that must never be cached on this site. */
  get rules() { return { paths: list("NEVER_CACHE_PATHS"), cookies: list("NEVER_CACHE_COOKIES") }; },
  /** Set to 1 when WordPress sends phones different HTML, for example through a mobile theme. */
  get separatePhonePages() { return process.env.SEPARATE_PHONE_PAGES === "1"; },
};

/** The address this visitor used. It works on every domain added to the project, without any setting. */
export function publicUrl(request: { headers: Headers; url: string }): string {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/$/, "");
  const first = (name: string) => request.headers.get(name)?.split(",")[0].trim();
  const own = new URL(request.url);
  const host = first("x-forwarded-host") || first("host") || own.host;
  return `${first("x-forwarded-proto") || own.protocol.replace(":", "")}://${/^[\w.:[\]-]+$/.test(host) ? host : own.host}`;
}

/** Cache tag shared by every cached page. */
export const SITE_TAG = "wp-site";
