import assert from "node:assert/strict";
import { test } from "node:test";
import { smallCapsRuns } from "./smallCaps.ts";

test("only small letters become small runs", () => {
  assert.deepEqual(smallCapsRuns("BB notes 2"), [
    { text: "BB ", small: false },
    { text: "notes", small: true },
    { text: " 2", small: false },
  ]);
  assert.deepEqual(smallCapsRuns("été"), [{ text: "été", small: true }]);
  assert.deepEqual(smallCapsRuns(""), []);
});
