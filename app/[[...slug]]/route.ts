import type { NextRequest } from "next/server";
import { config, NotConnected, publicUrl, SITE_TAG } from "@/lib/config";
import { addBrowserScript, asGuest, canFollow, type Direct, isFormAddress, isGuest, readDirect, shareCookie } from "@/lib/direct";
import { classify, isTooOld, isWrongFile, pageQuery, requestHeaders, responseHeaders, rewriteCookie, rewriteUrls } from "@/lib/rewrite";

/**
 * Serves any WordPress page with its own theme or page-builder design.
 * A React page added under app/ (for example app/about/page.tsx) takes over its URL.
 */

const TEXT = /^(text\/(html|css|xml|xsl|plain|javascript)|application\/(json|xml|(x-)?javascript|[\w.-]+\+(json|xml)))/;
/** Players ask for these in parts, which a CDN answers with the whole file once it has kept a copy. */
const MEDIA = /^(video|audio)\//;
const PHONE = /Mobile|Android|iPhone|iPod/;
/** Some hosts refuse requests that do not name a browser. */
const AGENT = "Mozilla/5.0 (compatible; HeadlessNext)";

/** Gives up when WordPress does not start answering in time. A long download may take longer than this. */
async function askWordPress(url: string, options: RequestInit, seconds: number): Promise<Response> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), seconds * 1000);
  try {
    return await fetch(url, { redirect: "manual", ...options, signal: abort.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** Whether this visitor's browser may talk to WordPress itself. The answer is kept like a page. */
async function directMode(site: string): Promise<Direct | null> {
  try {
    const answer = await askWordPress(`${config.wpUrl}/?headlessnext_direct=1`, {
      headers: { "user-agent": AGENT, "x-headlessnext-front-end": config.secret, "x-headlessnext-url": config.liveUrl },
      cache: "force-cache",
      next: { tags: [SITE_TAG], revalidate: 3600 },
    }, 10);
    return answer.ok ? readDirect(await answer.text(), config.wpUrl, site) : null;
  } catch {
    return null;
  }
}

async function send(request: NextRequest, upstream: Response, cacheControl: string, withCookies: boolean, mode: string): Promise<Response> {
  const site = publicUrl(request);
  const headers = responseHeaders(upstream.headers);
  headers.set("cache-control", cacheControl);
  headers.set("x-headless-mode", mode);
  const location = upstream.headers.get("location");
  if (location) headers.set("location", rewriteUrls(location, config.wpUrl, site));
  const cookies = withCookies ? upstream.headers.getSetCookie() : [];
  const type = upstream.headers.get("content-type") ?? "";
  const isPage = mode !== "asset" && type.startsWith("text/html");
  const direct = isPage || cookies.length ? await directMode(site) : null;
  for (const c of cookies) headers.append("set-cookie", shareCookie(rewriteCookie(c), direct));

  const partial = upstream.status === 206;
  if (upstream.body && !partial && TEXT.test(type)) {
    headers.delete("etag");
    headers.delete("accept-ranges");
    const text = rewriteUrls(await upstream.text(), config.wpUrl, site);
    return new Response(isPage && direct ? addBrowserScript(text, config.wpUrl, mode === "cached" || isGuest(request.headers.get("cookie") ?? "")) : text, { status: upstream.status, headers });
  }
  // Video players need the size. It is only right when nothing was unpacked on the way.
  const size = upstream.headers.get("content-length");
  if (size && !upstream.headers.get("content-encoding")) headers.set("content-length", size);
  return new Response(upstream.body, { status: upstream.status, headers });
}

async function passThrough(request: NextRequest, target: string): Promise<Response> {
  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const upstream = await askWordPress(target, {
    method: request.method,
    headers: requestHeaders(request.headers, config.wpUrl, publicUrl(request), config.secret, config.liveUrl),
    body: hasBody ? await request.arrayBuffer() : undefined,
    cache: "no-store",
  }, 120);
  return send(request, upstream, "private, no-store", true, "dynamic");
}

async function sendFile(request: NextRequest, target: string): Promise<Response> {
  const headers = new Headers({ "user-agent": AGENT });
  for (const name of ["range", "if-range", "if-modified-since"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  // Part of a packed file cannot be unpacked.
  if (headers.has("range")) headers.set("accept-encoding", "identity");
  const upstream = await askWordPress(target, { headers, cache: "no-store" }, 60);
  if (upstream.ok && isWrongFile(request.nextUrl.pathname, upstream.headers.get("content-type"))) {
    await upstream.body?.cancel();
    return new Response(null, { status: 302, headers: { location: target, "cache-control": "no-store" } });
  }
  const keep = MEDIA.test(upstream.headers.get("content-type") ?? "") ? "public, max-age=86400" : "public, max-age=86400, s-maxage=86400";
  return send(request, upstream, upstream.ok || upstream.status === 304 ? keep : "no-store", false, "asset");
}

async function handle(request: NextRequest): Promise<Response> {
  const { pathname, search, searchParams } = request.nextUrl;
  const mode = classify(request.method, pathname, searchParams, request.headers.get("cookie") ?? "", config.rules);
  const target = config.wpUrl + pathname + search;

  if (mode === "blocked") return new Response("Not found", { status: 404 });
  if (mode === "admin") return Response.redirect(target, 302);
  if (mode === "dynamic" && isFormAddress(pathname, searchParams) && canFollow(request.headers.get("sec-fetch-mode")) && (await directMode(publicUrl(request)))) {
    // 307 repeats the form with everything in it. WordPress needs the full address of the page it was on.
    return new Response(null, { status: 307, headers: { location: asGuest(target, isGuest(request.headers.get("cookie") ?? "")), "cache-control": "private, no-store", "referrer-policy": "no-referrer-when-downgrade" } });
  }
  if (mode === "dynamic") return passThrough(request, target);
  if (mode === "asset") return sendFile(request, target);

  // Cached page: fetched without cookies, so one visitor's data can never reach another.
  const phone = config.separatePhonePages && PHONE.test(request.headers.get("user-agent") ?? "");
  const upstream = await askWordPress(config.wpUrl + pathname + pageQuery(searchParams), {
    headers: {
      "user-agent": phone ? `${AGENT} Mobile` : AGENT,
      "x-headlessnext-front-end": config.secret,
      "x-headlessnext-url": config.liveUrl,
    },
    cache: "force-cache",
    next: { tags: [SITE_TAG], revalidate: 3600 },
  }, 60);
  if (/no-store|no-cache|private/.test(upstream.headers.get("cache-control") ?? "")) return passThrough(request, target);
  if (isTooOld(upstream.headers.get("date"), config.maxPageAge)) {
    // An old page is better than an error while WordPress is down.
    const fresh = await passThrough(request, target).catch(() => null);
    if (fresh && fresh.status < 500) return fresh;
  }
  return send(request, upstream, "public, max-age=0, must-revalidate", false, mode);
}

function message(status: number, title: string, text: string): Response {
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>${title}</title><body style="font:1.1rem/1.6 system-ui;max-width:34rem;margin:20vh auto;padding:0 1.5rem">
<h1>${title}</h1><p>${text}</p></body></html>`;
  return new Response(html, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

async function answer(request: NextRequest): Promise<Response> {
  try {
    return await handle(request);
  } catch (reason) {
    if (reason instanceof NotConnected) {
      return message(503, "Connect your WordPress site", "Copy the key from Settings, Live Site in WordPress into HEADLESSNEXT_KEY in your hosting settings, then deploy again.");
    }
    console.error(`WordPress did not answer ${request.method} ${request.nextUrl.pathname}:`, reason);
    return message(502, "This page is not available right now", "Please try again in a minute.");
  }
}

export { answer as GET, answer as HEAD, answer as POST, answer as PUT, answer as PATCH, answer as DELETE };
