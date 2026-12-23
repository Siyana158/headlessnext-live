import assert from "node:assert/strict";
import { test } from "node:test";
import { classify } from "../lib/rewrite.ts";

const mode = (path: string, method = "GET") => classify(method, path, new URLSearchParams(), "");

test("serves the dashboard's scripts and styles but not the dashboard", () => {
  assert.equal(mode("/wp-admin/js/password-strength-meter.min.js"), "asset");
  assert.equal(mode("/wp/wp-admin/css/forms.min.css"), "asset");
  for (const path of ["/wp-admin/", "/wp-admin/index.php", "/wp-admin/js/", "/wp-admin/js/x.php", "/wp-login.php"]) assert.equal(mode(path), "admin", path);
  assert.equal(mode("/wp-admin/js/common.js", "POST"), "admin");
});
