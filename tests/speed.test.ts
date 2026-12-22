import assert from "node:assert/strict";
import { test } from "node:test";
import { formatTime, median, verdict } from "../lib/speed.ts";

test("median ignores one slow answer", () => {
  assert.equal(median([9, 5, 400]), 9);
  assert.equal(median([4, 8]), 6);
  assert.ok(Number.isNaN(median([])));
});

test("times are readable", () => {
  assert.equal(formatTime(1530), "1.53 s");
  assert.equal(formatTime(6.2), "6 ms");
  assert.equal(formatTime(0.2), "1 ms");
});

test("the verdict follows the measurement", () => {
  assert.equal(verdict(1500, 10), "Next.js answered 1.49 s sooner.");
  assert.equal(verdict(10, 200), "WordPress answered 190 ms sooner this time.");
  assert.equal(verdict(100, 98), "Both answered in about the same time.");
});
