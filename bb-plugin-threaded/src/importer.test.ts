import assert from "node:assert/strict";
import { test } from "node:test";
import { planImport } from "./importer.ts";

const threads = [
  { id: "a", projectId: "p" },
  { id: "b", projectId: "p" },
  { id: "c", projectId: "q" },
];

test("settles of known threads come over; gone threads are counted, brought-back ones are not settles", () => {
  const plan = planImport(
    [
      { threadId: "a", settledAt: 5, override: "settled" },
      { threadId: "b", settledAt: 6, override: null },
      { threadId: "c", settledAt: 7, override: "active" },
      { threadId: "gone", settledAt: 8, override: null },
      { threadId: "x", settledAt: null, override: null },
    ],
    [],
    threads,
    { settled: {}, order: {} },
  );
  assert.deepEqual(plan, { settled: { a: 5, b: 6 }, order: {}, skipped: 1 });
});

test("what Threaded already holds wins", () => {
  const plan = planImport([{ threadId: "a", settledAt: 5, override: null }], ["c", "b", "a"], threads, { settled: { a: 1 }, order: { p: ["b"] } });
  assert.deepEqual(plan, { settled: {}, order: { q: ["c"] }, skipped: 0 });
});

test("the order splits by project and keeps its sequence", () => {
  const plan = planImport([], ["b", "c", "a", "gone"], threads, { settled: {}, order: {} });
  assert.deepEqual(plan.order, { p: ["b", "a"], q: ["c"] });
});
