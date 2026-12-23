import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { addBrowserScript, asGuest, canFollow, isFormAddress, isGuest, readDirect, shareCookie } from "../lib/direct.ts";

const WP = "https://cms.shop.com";
const LIVE = "https://www.shop.com";
const direct = { origin: LIVE, domain: "shop.com" };

test("trusts only an answer that fits both addresses", () => {
  assert.deepEqual(readDirect(JSON.stringify(direct), WP, LIVE), direct);
  assert.equal(readDirect(JSON.stringify(direct), WP, "https://shop.vercel.app"), null);
  assert.equal(readDirect(JSON.stringify({ origin: LIVE, domain: "" }), WP, LIVE), null);
  assert.equal(readDirect(JSON.stringify({ origin: LIVE, domain: "hop.com" }), WP, LIVE), null);
  assert.equal(readDirect(JSON.stringify({ origin: LIVE, domain: "shop.com; Secure" }), WP, LIVE), null);
  assert.equal(readDirect("<!doctype html>", WP, LIVE), null);
});
test("knows the addresses that hosts guard", () => {
  const q = (s = "") => new URLSearchParams(s);
  assert.ok(isFormAddress("/wp-comments-post.php", q()));
  assert.ok(isFormAddress("/wp-admin/admin-post.php", q()));
  assert.ok(isFormAddress("/wp-login.php", q("action=postpass")));
  assert.ok(!isFormAddress("/wp-login.php", q()));
  assert.ok(!isFormAddress("/contact/", q()));
  assert.ok(canFollow("navigate") && !canFollow("cors") && !canFollow(null));
});
test("shares only the cookies that say who the visitor is", () => {
  assert.equal(shareCookie("wp-postpass_1=a; Path=/", direct), "wp-postpass_1=a; Path=/; Domain=shop.com");
  assert.equal(shareCookie("wordpress_sec_1=a; Path=/", direct), "wordpress_sec_1=a; Path=/");
  assert.equal(shareCookie("wp-postpass_1=a; Path=/", null), "wp-postpass_1=a; Path=/");
});
test("tells WordPress when the visitor is a guest on the live site", () => {
  assert.ok(isGuest("") && isGuest("woocommerce_items_in_cart=1"));
  assert.ok(!isGuest("a=1; wordpress_logged_in_12ab=x"));
  assert.equal(asGuest(`${WP}/wp-comments-post.php`, true), `${WP}/wp-comments-post.php?headlessnext_guest=1`);
  assert.equal(asGuest(`${WP}/wp-login.php?action=postpass`, true), `${WP}/wp-login.php?action=postpass&headlessnext_guest=1`);
  assert.equal(asGuest(`${WP}/a`, false), `${WP}/a`);
});
for (const guest of [true, false]) test(`sends admin-ajax to WordPress with cookies and leaves the rest alone, guest: ${guest}`, () => {
  const mark = (first: string) => (guest ? `${first}headlessnext_guest=1` : "");
  const html = addBrowserScript('<html><head lang="en"><title>x</title></head>', WP, guest);
  assert.match(html, /^<html><head lang="en"><script>/);
  const seen: { url: string; credentials: boolean }[] = [];
  class Xhr {
    withCredentials = false;
    url = "";
    open(_: string, url: string) { this.url = url; }
    send() { seen.push({ url: this.url, credentials: this.withCredentials }); }
  }
  const window = { fetch: (url: string, options: { credentials?: string } = {}) => seen.push({ url, credentials: options.credentials === "include" }) };
  vm.runInNewContext(html.match(/<script>([\s\S]*)<\/script>/)![1], { window, XMLHttpRequest: Xhr, URL, Object, location: { origin: LIVE }, document: { baseURI: `${LIVE}/a/` } });
  for (const url of ["/wp-admin/admin-ajax.php?a=1", `${WP}/wp-admin/admin-ajax.php`, "/contact/", "https://other.com/wp-admin/admin-ajax.php"]) {
    const xhr = new Xhr();
    xhr.open("POST", url);
    xhr.send();
    window.fetch(url);
  }
  const both = (url: string, credentials: boolean) => [{ url, credentials }, { url, credentials }];
  assert.deepEqual(JSON.parse(JSON.stringify(seen)), [...both(`${WP}/wp-admin/admin-ajax.php?a=1${mark("&")}`, true), ...both(`${WP}/wp-admin/admin-ajax.php${mark("?")}`, true), ...both("/contact/", false), ...both("https://other.com/wp-admin/admin-ajax.php", false)]);
});
