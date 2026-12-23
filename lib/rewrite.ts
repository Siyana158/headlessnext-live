/** Helpers that turn WordPress output into output served by the front end. */

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const slashEscaped = (s: string) => s.replace(/\//g, "\\/");

/**
 * Point every WordPress URL in a text response (HTML, CSS, JSON) at the public site.
 * Covers plain, JSON-escaped (http:\/\/), percent-encoded and percent-encoded JSON URLs,
 * plus root-relative URLs when WordPress lives in a sub-folder.
 * Older content often mixes http, https, www and "//host" forms of the same address, so all of them count.
 */
export function rewriteUrls(text: string, wpUrl: string, publicUrl: string): string {
  const end = "(?![\\w.-])";
  let out = text;
  const encodings = [(s: string) => s, slashEscaped, encodeURIComponent, (s: string) => encodeURIComponent(slashEscaped(s))];
  const wp = new URL(wpUrl);
  const base = wp.pathname.replace(/\/$/, "");
  const place = wp.host.replace(/^www\./, "") + base;
  const publicNoScheme = publicUrl.replace(/^https?:/, "");
  for (const encode of encodings) {
    const colon = escapeRegExp(encode(":"));
    const pattern = `(?:(https?${colon})|(?<!${colon}))${escapeRegExp(encode("//"))}(?:www\\.)?${escapeRegExp(encode(place))}${end}`;
    out = out.replace(new RegExp(pattern, "g"), (_, scheme) => encode(scheme ? publicUrl : publicNoScheme));
  }
  if (base) {
    out = out.replace(new RegExp(`(["'(=]\\s*)${escapeRegExp(base)}(?=[/?])`, "g"), "$1");
    out = out.replace(new RegExp(`(["'])${escapeRegExp(slashEscaped(base))}(?=\\\\/|\\?)`, "g"), "$1");
    out = out.replace(new RegExp(`(%22)${escapeRegExp(encodeURIComponent(slashEscaped(base)))}(?=%5C%2F|%3F)`, "g"), "$1");
  }
  return out;
}

/** WordPress cookies are scoped to its own folder and host; make them work on the public site. */
export function rewriteCookie(cookie: string): string {
  return cookie.replace(/;\s*domain=[^;]*/i, "").replace(/;\s*path=[^;]*/i, "; Path=/");
}

// Connection details that belong to one hop, or that this app sets itself.
const SKIP_REQUEST = /^(host|if-none-match|if-modified-since|connection|keep-alive|transfer-encoding|content-length|accept-encoding|expect|upgrade|te|trailer|proxy-.*|origin|referer|forwarded|x-forwarded-.*|x-real-ip|x-middleware-.*|x-invoke-.*|x-nextjs-.*|next-.*|rsc)$/;
const SKIP_RESPONSE = /^(connection|keep-alive|transfer-encoding|content-length|content-encoding|set-cookie|location|link|cache-control|expires|pragma|date|vary|server|x-powered-by|x-pingback|access-control-.*)$/;

/** Headers for a request passed on to WordPress. */
export function requestHeaders(from: Headers, wpUrl: string, publicUrl: string, secret: string, liveUrl = ""): Headers {
  const headers = new Headers();
  from.forEach((value, name) => {
    if (!SKIP_REQUEST.test(name)) headers.set(name, value);
  });
  // WordPress only sends people back to its own address, so the referer has to be one.
  const referer = from.get("referer");
  if (referer) headers.set("referer", rewriteUrls(referer, publicUrl, wpUrl));
  // Orders, forms and spam checks need the visitor's address, not this server's.
  const visitor = from.get("x-forwarded-for")?.split(",")[0].trim();
  if (visitor) {
    headers.set("x-forwarded-for", visitor);
    headers.set("x-real-ip", visitor);
  }
  // Lets the plugin in WordPress trust the address above and learn where the live site is.
  headers.set("x-headlessnext-front-end", secret);
  headers.set("x-headlessnext-url", liveUrl);
  return headers;
}

/** Headers from WordPress that are safe to hand to the visitor. */
export function responseHeaders(from: Headers): Headers {
  const headers = new Headers();
  from.forEach((value, name) => {
    if (!SKIP_RESPONSE.test(name)) headers.set(name, value);
  });
  return headers;
}

/** Forms carry a security code that WordPress stops accepting after 12 to 24 hours. */
export function isTooOld(dateHeader: string | null, maxAgeSeconds: number, now = Date.now()): boolean {
  const made = Date.parse(dateHeader ?? "");
  return Number.isNaN(made) || now - made > maxAgeSeconds * 1000;
}

const DYNAMIC_PATH = /^(?:\/index\.php)?\/(cart|checkout|my-account|wc-api)(\/|$)|\/(wp-json|wp-comments-post\.php|wp-admin\/admin-(ajax|post)\.php)(\/|$)/;
const FILE = /\.(css|m?js|map|png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|otf|eot|mp4|webm|mov|mp3|m4a|ogg|wav|pdf|zip|docx?|xlsx?|pptx?|csv)$/i;
const PERSONAL_COOKIE = /(^|;\s*)(wordpress_logged_in_|woocommerce_items_in_cart|wp_woocommerce_session_|edd_items_in_cart|comment_author_|wp-postpass_)/;
const TRACKING_PARAM = /^(utm_\w+|gclid|gbraid|wbraid|fbclid|msclkid|mc_cid|mc_eid)$/;
/** WordPress's own page addresses on sites without "pretty" permalinks, such as ?page_id=2. */
const PAGE_PARAM = /^(p|page_id|attachment_id|cat|tag|author|m|year|monthnum|day|paged|page|name|pagename|post_type|product|product_cat|product_tag)$/;
const PREVIEW_PARAM = /^(preview|preview_id|elementor-preview|customize_changeset_uuid)$/;

/** Paths and cookies that only this site uses, for example a membership area. */
export type SiteRules = { paths: string[]; cookies: string[] };
const NO_RULES: SiteRules = { paths: [], cookies: [] };

export type Mode = "blocked" | "admin" | "asset" | "dynamic" | "cached";

/** The part of the query string that decides which page is shown. */
export function pageQuery(query: URLSearchParams): string {
  const kept = [...query].filter(([key]) => PAGE_PARAM.test(key)).sort(([a], [b]) => a.localeCompare(b));
  return kept.length ? `?${new URLSearchParams(kept)}` : "";
}

/**
 * Some web hosts answer a server's request for a script or style with a page that checks the browser.
 * The visitor's own browser gets the real file, so it is sent to WordPress for it.
 */
export const isWrongFile = (path: string, type: string | null) => /\.(js|css)$/.test(path) && /^text\/html/i.test(type ?? "");

/** Decide how a request is served. Anything personal or uncertain is never cached. */
export function classify(method: string, path: string, query: URLSearchParams, cookies: string, rules = NO_RULES): Mode {
  if (/^\/xmlrpc\.php/.test(path)) return "blocked";
  // The form on a password-protected page posts here, and its cookie has to reach the public site.
  if (/\/wp-login\.php$/.test(path) && query.get("action") === "postpass") return "dynamic";
  // Shop account pages use a few of the dashboard's own scripts and styles.
  if ((method === "GET" || method === "HEAD") && /^(\/[\w-]+)?\/wp-admin\/(js|css|images)\/[\w./-]+\.(js|css|png|gif|svg)$/.test(path)) return "asset";
  // WordPress itself may live one folder deeper than the site.
  if (/^(\/[\w-]+)?\/wp-(login\.php|admin(\/|$))/.test(path) && !/\/wp-admin\/admin-(ajax|post)\.php$/.test(path)) return "admin";
  if (method !== "GET" && method !== "HEAD") return "dynamic";
  if (/\/wp-(content|includes)\//.test(path) || FILE.test(path)) return "asset";
  // Previews need the editor's WordPress login, which only exists on the WordPress address.
  if ([...query.keys()].some((key) => PREVIEW_PARAM.test(key))) return "admin";
  if (DYNAMIC_PATH.test(path) || PERSONAL_COOKIE.test(cookies)) return "dynamic";
  if (rules.paths.some((p) => path === p || path.startsWith(`${p.replace(/\/$/, "")}/`))) return "dynamic";
  if (cookies.split(/;\s*/).some((cookie) => rules.cookies.some((name) => cookie.startsWith(name)))) return "dynamic";
  if ([...query.keys()].some((key) => !TRACKING_PARAM.test(key) && !PAGE_PARAM.test(key))) return "dynamic";
  return "cached";
}
