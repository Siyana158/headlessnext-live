/**
 * Compares a WordPress site with the same site served by this app.
 * Usage: node scripts/check-site.mjs <WordPress URL> <public URL> [number of pages]
 * It only reads pages. It never submits a form or follows a link that changes something.
 */
const [wp, pub, limit = "15"] = process.argv.slice(2).map((s) => s.replace(/\/$/, ""));
if (!wp || !pub) {
  console.error("Usage: node scripts/check-site.mjs <WordPress URL> <public URL> [number of pages]");
  process.exit(2);
}

const TIMEOUT = 60_000;
const problems = [];
const notes = [];
const problem = (path, text) => problems.push(`${path}  ${text}`);

async function get(url, headers = {}) {
  const response = await fetch(url, { redirect: "manual", headers, signal: AbortSignal.timeout(TIMEOUT) });
  const type = response.headers.get("content-type") ?? "";
  const body = /text|json|xml|javascript/.test(type) ? await response.text() : (await response.arrayBuffer()).byteLength;
  return { status: response.status, headers: response.headers, type, body, url };
}

/** Follows redirects by hand, so loops and jumps to the wrong site are noticed. */
async function follow(base, path) {
  let url = base + path;
  for (let hop = 0; hop < 6; hop++) {
    const result = await get(url);
    const location = result.headers.get("location");
    if (result.status < 300 || result.status > 399 || !location) return { ...result, hops: hop };
    const next = new URL(location, url).href;
    if (next !== base && !next.startsWith(`${base}/`) && !next.startsWith(`${base}?`)) return { ...result, hops: hop, leftTo: next };
    url = next;
  }
  return { status: "redirect loop", headers: new Headers(), type: "", body: "", hops: 6 };
}

const decode = (s) => s.replace(/&(amp|#0?38);/g, "&");
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const wpPlace = new URL(wp).host + new URL(wp).pathname.replace(/\/$/, "");
const leftover = new RegExp(
  ["/", "\\/", "%2F", "%5C%2F"].map((slash) => escape(slash + slash + wpPlace.split("/").join(slash))).join("|") + "(?![\\w.-])", "gi");

/** What a visitor reads, without markup, addresses and one-time codes. */
const visibleText = (html) => String(html)
  .replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/<[^>]+>/g, " ")
  .replace(/https?:\/\/\S+/g, " ").replace(/\s+/g, " ").trim();
const title = (html) => String(html).match(/<title[^>]*>([^<]*)/i)?.[1].trim() ?? "";
const bodyClass = (html) => String(html).match(/<body[^>]*class=["']([^"']*)/i)?.[1] ?? "";

function linksIn(html) {
  const found = [];
  for (const [, href] of String(html).matchAll(/<a\b[^>]*?href=["']([^"'#]+)/gi)) {
    let url;
    try { url = new URL(decode(href), `${wp}/`); } catch { continue; }
    if (!url.href.startsWith(`${wp}/`)) continue;
    const path = url.href.slice(wp.length);
    if (/wp-(login|admin|content|json)|logout|\.\w{2,4}$/.test(path)) continue;
    if ([...url.searchParams.keys()].some((k) => !/^(p|page_id|cat|author|m|post_type|product|paged)$/.test(k))) continue;
    found.push(path);
  }
  return found;
}

async function choosePaths() {
  const home = await follow(wp, "/");
  const all = new Set(linksIn(home.body));
  const index = await follow(wp, "/wp-sitemap.xml");
  const maps = [...String(index.body).matchAll(/<loc>([^<]+)/g)].map((m) => decode(m[1])).filter((u) => u.startsWith(wp)).slice(0, 12);
  for (const map of maps) {
    const { body } = await follow(wp, map.slice(wp.length));
    for (const url of [...String(body).matchAll(/<loc>([^<]+)/g)].slice(0, 4)) if (decode(url[1]).startsWith(`${wp}/`)) all.add(decode(url[1]).slice(wp.length));
  }
  return ["/", ...[...all].filter((p) => p !== "/").slice(0, Number(limit))];
}

async function comparePage(path) {
  const [a, b] = [await follow(wp, path), await follow(pub, path)];
  if (a.status !== b.status) return problem(path, `WordPress answered ${a.status}, this app ${b.status}`);
  if (b.leftTo && !a.leftTo) return problem(path, `sends the visitor away to ${b.leftTo}`);
  if (typeof b.body !== "string") return;
  const left = b.body.replace(/<script>\(function\(w,b,g\)\{[\s\S]*?<\/script>/, "").match(leftover);
  if (left) problem(path, `${left.length} links still point to WordPress`);
  if (!b.type.includes("html")) return { path, mode: b.headers.get("x-headless-mode"), html: "" };
  if (title(a.body) !== title(b.body)) problem(path, `title differs: "${title(a.body)}" / "${title(b.body)}"`);
  if (bodyClass(a.body) !== bodyClass(b.body)) problem(path, "body classes differ, so the design may too");
  const [x, y] = [visibleText(a.body), visibleText(b.body)];
  if (x !== y) {
    let i = 0;
    while (x[i] === y[i]) i++;
    // Random blocks and one-time texts change on every visit, so compare WordPress with itself too.
    const again = visibleText((await follow(wp, path)).body);
    if (again === x) problem(path, `text differs: "${x.slice(Math.max(0, i - 20), i + 40)}" / "${y.slice(Math.max(0, i - 20), i + 40)}"`);
    else notes.push(`${path}  text changes on every visit in WordPress as well`);
  }
  const mode = b.headers.get("x-headless-mode");
  return { path, mode, html: b.body };
}

async function checkAssets(pages) {
  const urls = new Set();
  for (const { html } of pages) {
    for (const [, , value] of html.matchAll(/<(?:link|script|img|source|video)\b[^>]*?\s(href|src)=["']([^"']+)/gi)) {
      let url;
      try { url = new URL(decode(value), `${pub}/`).href; } catch { continue; }
      if (url.startsWith(`${pub}/wp-`) && !url.includes("/wp-json")) urls.add(url);
    }
  }
  const queue = [...urls];
  let bytes;
  let fromWordPress = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let url; (url = queue.pop()); ) {
      const path = url.slice(pub.length);
      const result = await get(url);
      if (result.status === 302 && result.headers.get("location") === wp + path) fromWordPress++;
      else if (result.status === 200 && /\.(js|css)$/.test(new URL(url).pathname) && result.type.includes("text/html")) {
        problem(path, "file: a web page arrived in place of the script or style");
      } else if (result.status !== 200) {
        const original = await get(wp + path);
        if (original.status !== result.status) problem(path, `file: WordPress ${original.status}, this app ${result.status}`);
      } else if (!bytes && typeof result.body === "number" && result.body > 200) bytes = path;
    }
  }));
  if (bytes) {
    // A CDN may answer with a whole picture it kept, which is fine, so ask for a copy it does not have.
    bytes += `?part=${Date.now()}`;
    const [a, b] = [await get(wp + bytes, { range: "bytes=0-99" }), await get(pub + bytes, { range: "bytes=0-99" })];
    if (a.status !== b.status) problem(bytes, `part of a file (needed for video): WordPress ${a.status}, this app ${b.status}`);
  }
  if (fromWordPress) notes.push(`${fromWordPress} scripts or styles come straight from WordPress, because its host does not give them to servers`);
  return urls.size;
}

const paths = await choosePaths();
const pages = [];
for (const path of paths) {
  const page = await comparePage(path);
  if (page) pages.push(page);
}
for (const path of ["/robots.txt", "/wp-sitemap.xml", "/feed/", "/no-such-page-for-this-check/", "/?s=a", "/wp-json/"]) {
  const page = await comparePage(path);
  if (page && path === "/wp-json/" && page.mode === "cached") problem(path, "personal data could be cached");
}
const files = await checkAssets(pages);
const cached = [];
for (const { path } of pages) cached.push((await follow(pub, path)).headers.get("x-headless-mode") === "cached");

console.log(`${problems.length ? "PROBLEMS" : "OK"}  ${wp}  pages: ${paths.length}, files: ${files}, served from cache: ${cached.filter(Boolean).length}`);
for (const line of problems.slice(0, 25)) console.log(`  - ${line}`);
if (problems.length > 25) console.log(`  - and ${problems.length - 25} more`);
for (const line of notes.slice(0, 5)) console.log(`  note: ${line}`);
process.exit(problems.length ? 1 : 0);
