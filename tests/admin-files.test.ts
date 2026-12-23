import assert from "node:assert/strict";
import { test } from "node:test";
import { classify, isWrongFile } from "../lib/rewrite.ts";

const mode = (path: string, method = "GET") => classify(method, path, new URLSearchParams(), "");

test("serves the dashboard's scripts and styles but not the dashboard", () => {
  assert.equal(mode("/wp-admin/js/password-strength-meter.min.js"), "asset");
  assert.equal(mode("/wp/wp-admin/css/forms.min.css"), "asset");
  for (const path of ["/wp-admin/", "/wp-admin/index.php", "/wp-admin/js/", "/wp-admin/js/x.php", "/wp-login.php"]) assert.equal(mode(path), "admin", path);
  assert.equal(mode("/wp-admin/js/common.js", "POST"), "admin");
});

test("notices a web page that arrives in place of a script or style", () => {
  assert.equal(isWrongFile("/wp-admin/js/a.min.js", "text/html"), true);
  assert.equal(isWrongFile("/wp-content/a.css", "text/html; charset=UTF-8"), true);
  assert.equal(isWrongFile("/wp-admin/js/a.min.js", "text/javascript"), false);
  assert.equal(isWrongFile("/wp-content/uploads/page.html", "text/html"), false);
  assert.equal(isWrongFile("/wp-content/a.js", null), false);
});
