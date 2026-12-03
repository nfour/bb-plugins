import assert from "node:assert/strict";
import { test } from "node:test";
import { delayOf, pieces } from "./stream.ts";

test("pieces: words and the space between them, in order", () => {
  assert.deepEqual(pieces(" ab  cd\nef"), [" ", "ab", "  ", "cd", "\n", "ef"]);
  assert.deepEqual(pieces(""), []);
});

test("delayOf: spread over the burst, capped, first word at once", () => {
  assert.equal(delayOf(0, 1), 0);
  assert.equal(delayOf(0, 10), 0);
  assert.equal(delayOf(9, 10), 162);
  assert.equal(delayOf(47, 48), 700);
  assert.ok(delayOf(5, 40) < delayOf(6, 40));
});
