import test from "node:test";
import assert from "node:assert/strict";
import { classify, isTooOld, pageQuery, requestHeaders, responseHeaders, rewriteCookie, rewriteUrls } from "../lib/rewrite.ts";

const WP = "http://localhost/shop";
const PUB = "https://example.com";
const r = (s: string) => rewriteUrls(s, WP, PUB);
const c = (method: string, url: string, cookies = "") => {
  const u = new URL(url, PUB);
  return classify(method, u.pathname, u.searchParams, cookies);
};

test("rewrites plain, escaped and encoded URLs", () => {
  assert.equal(r('<a href="http://localhost/shop/a/">'), '<a href="https://example.com/a/">');
  assert.equal(r('"http:\\/\\/localhost\\/shop\\/a"'), '"https:\\/\\/example.com\\/a"');
  assert.equal(r("?u=http%3A%2F%2Flocalhost%2Fshop%2Fa"), "?u=https%3A%2F%2Fexample.com%2Fa");
});
test("rewrites JSON that was percent-encoded, as the checkout block sends it", () => {
  const encoded = (u: string) => encodeURIComponent(JSON.stringify({ u }).replace(/\//g, "\\/"));
  assert.equal(r(encoded(WP + "/a.jpg")), encoded(PUB + "/a.jpg"));
  assert.equal(r(encoded("/shop/cart/")), encoded("/cart/"));
});
test("tells WordPress who the visitor is and which page they were on", () => {
  const h = requestHeaders(new Headers({ host: "example.com", origin: PUB, referer: PUB + "/contact/", "x-forwarded-for": "203.0.113.7, 10.0.0.1", "x-http-method-override": "PUT", "x-headlessnext-front-end": "guess" }), WP, PUB, "s3cret");
  assert.equal(h.get("x-headlessnext-front-end"), "s3cret");
  assert.equal(h.get("referer"), WP + "/contact/");
  assert.equal(h.get("x-real-ip"), "203.0.113.7");
  assert.equal(h.get("x-http-method-override"), "PUT");
  assert.equal(h.get("host"), null);
  assert.equal(h.get("origin"), null);
});
test("keeps download names and search rules, drops server details", () => {
  const h = responseHeaders(new Headers({ "content-disposition": "attachment", "x-robots-tag": "noindex", "x-powered-by": "PHP", "content-encoding": "gzip" }));
  assert.equal(h.get("content-disposition"), "attachment");
  assert.equal(h.get("x-robots-tag"), "noindex");
  assert.equal(h.get("x-powered-by"), null);
  assert.equal(h.get("content-encoding"), null);
});
test("spots pages too old for their forms to work", () => {
  const now = Date.parse("2026-01-02T00:00:00Z");
  assert.equal(isTooOld("Thu, 01 Jan 2026 23:00:00 GMT", 6 * 3600, now), false);
  assert.equal(isTooOld("Thu, 01 Jan 2026 12:00:00 GMT", 6 * 3600, now), true);
  assert.equal(isTooOld(null, 6 * 3600, now), true);
});
test("rewrites root-relative URLs from a sub-folder install", () => {
  assert.equal(r('"\\/shop\\/?wc-ajax=x"'), '"\\/?wc-ajax=x"');
  assert.equal(r('action="/shop/cart/"'), 'action="/cart/"');
});
test("leaves other sites alone", () => {
  assert.equal(r('"http://localhost/shop-two/a"'), '"http://localhost/shop-two/a"');
});
test("moves cookies to the public site", () => {
  assert.equal(rewriteCookie("a=1; path=/shop/; domain=x.y; HttpOnly"), "a=1; Path=/; HttpOnly");
});
test("never caches personal or uncertain requests", () => {
  assert.equal(c("GET", "/about/"), "cached");
  assert.equal(c("GET", "/about/?utm_source=x"), "cached");
  assert.equal(c("GET", "/?s=hello"), "dynamic");
  assert.equal(c("POST", "/about/"), "dynamic");
  assert.equal(c("GET", "/cart/"), "dynamic");
  assert.equal(c("GET", "/about/", "x=1; woocommerce_items_in_cart=1"), "dynamic");
  assert.equal(c("GET", "/about/", "wordpress_logged_in_abc=1"), "dynamic");
});
test("keeps admin on WordPress and blocks xmlrpc", () => {
  assert.equal(c("GET", "/wp-admin/"), "admin");
  assert.equal(c("GET", "/wp-login.php"), "admin");
  assert.equal(c("POST", "/wp-admin/admin-ajax.php"), "dynamic");
  assert.equal(c("POST", "/xmlrpc.php"), "blocked");
});
test("covers http, https, www and scheme-less forms of the WordPress address", () => {
  const s = (t: string) => rewriteUrls(t, "https://www.site.com", PUB);
  assert.equal(s('"http://site.com/a"'), '"https://example.com/a"');
  assert.equal(s('"https://www.site.com/a"'), '"https://example.com/a"');
  assert.equal(s('src="//site.com/a.js"'), 'src="//example.com/a.js"');
  assert.equal(s('"https:\\/\\/site.com\\/a"'), '"https:\\/\\/example.com\\/a"');
  assert.equal(s('"https://cdn.site.com/a" "https://site.com.au/"'), '"https://cdn.site.com/a" "https://site.com.au/"');
  assert.equal(s('"wss://site.com/a"'), '"wss://site.com/a"');
});
test("changes nothing twice when only www differs", () => {
  assert.equal(rewriteUrls('"https://site.com/a" "https://www.site.com/b"', "https://site.com", "https://www.site.com"), '"https://www.site.com/a" "https://www.site.com/b"');
});
test("caches plain permalinks but not previews or searches", () => {
  assert.equal(c("GET", "/?page_id=2"), "cached");
  assert.equal(c("GET", "/?page_id=2&preview=true"), "admin");
  assert.equal(c("GET", "/?page_id=2&add-to-cart=5"), "dynamic");
  assert.equal(pageQuery(new URLSearchParams("utm_source=x&paged=2&cat=3")), "?cat=3&paged=2");
});
test("supports WordPress in its own folder, custom folders and index.php permalinks", () => {
  assert.equal(c("GET", "/wp/wp-content/a.css"), "asset");
  assert.equal(c("GET", "/app/uploads/a.jpg"), "asset");
  assert.equal(c("GET", "/wp/wp-admin/"), "admin");
  assert.equal(c("POST", "/wp/wp-admin/admin-ajax.php"), "dynamic");
  assert.equal(c("GET", "/index.php/wp-json/x"), "dynamic");
  assert.equal(c("POST", "/wp-login.php?action=postpass"), "dynamic");
});
test("site rules keep a members area out of the cache", () => {
  const rules = { paths: ["/members"], cookies: ["my_session"] };
  const q = new URLSearchParams();
  assert.equal(classify("GET", "/members/a/", q, "", rules), "dynamic");
  assert.equal(classify("GET", "/members-news/", q, "", rules), "cached");
  assert.equal(classify("GET", "/about/", q, "a=1; my_session_x=2", rules), "dynamic");
});
