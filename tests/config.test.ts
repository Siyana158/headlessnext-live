import test from "node:test";
import assert from "node:assert/strict";
import { publicUrl, readKey } from "../lib/config.ts";

const key = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

test("reads the key from the plugin and refuses anything else", () => {
  const good = { url: "https://site.com", secret: "a".repeat(40) };
  assert.deepEqual(readKey(` ${key(good)}\n`), good);
  assert.equal(readKey(key({ url: "site.com", secret: "a".repeat(40) })), null);
  assert.equal(readKey(key({ url: "https://site.com", secret: "short" })), null);
  assert.equal(readKey("hello"), null);
  assert.equal(readKey(""), null);
});
test("uses the address the visitor used", () => {
  const at = (headers: Record<string, string>) => publicUrl({ headers: new Headers(headers), url: "http://localhost:3105/a" });
  assert.equal(at({ host: "shop.example", "x-forwarded-proto": "https" }), "https://shop.example");
  assert.equal(at({ "x-forwarded-host": "my.vercel.app", "x-forwarded-proto": "https" }), "https://my.vercel.app");
  assert.equal(at({ host: 'bad"><script>' }), "http://localhost:3105");
});
