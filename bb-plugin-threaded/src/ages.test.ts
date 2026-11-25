import assert from "node:assert/strict";
import { test } from "node:test";
import { nextChange } from "./ages.ts";
import { ageLabel } from "./layout.ts";

const M = 60_000;
const H = 60 * M;
const D = 24 * H;

test("the wait ends exactly where the label changes", () => {
  const now = 1_000_000_000_000;
  for (const age of [0, 30_000, 5 * M + 1, 59 * M, 2 * H + 7 * M, 23 * H + 59 * M, 3 * D + 5 * H, 40 * D]) {
    const at = now - age;
    const wait = nextChange(at, now);
    assert.ok(wait > 0);
    assert.equal(ageLabel(at, now + wait - 1), ageLabel(at, now), `same label just before, age ${age}`);
    assert.notEqual(ageLabel(at, now + wait), ageLabel(at, now), `new label at the change, age ${age}`);
  }
});
