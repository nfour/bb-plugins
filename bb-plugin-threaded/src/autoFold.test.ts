import assert from "node:assert/strict";
import { test } from "node:test";
import { decideAutoFolds, type FoldThread } from "./autoFold.ts";

const HOUR = 3_600_000;
const NOW = 100 * HOUR;
const thread = (id: string, projectId = "p", extra: Partial<FoldThread> = {}): FoldThread => ({ id, projectId, live: false, latestAttentionAt: 0, ...extra });

test("a project folds once its last thread has been settled for the wait", () => {
  const threads = [thread("a"), thread("b")];
  assert.deepEqual(decideAutoFolds(threads, { a: NOW - 9 * HOUR, b: NOW - 6 * HOUR }, {}, 6, NOW).fold, ["p"]);
  assert.deepEqual(decideAutoFolds(threads, { a: NOW - 9 * HOUR, b: NOW - 5 * HOUR }, {}, 6, NOW).fold, []);
});

test("any thread not resting in Settled keeps the project open", () => {
  const old = NOW - 9 * HOUR;
  assert.deepEqual(decideAutoFolds([thread("a"), thread("b")], { a: old }, {}, 6, NOW).fold, []);
  assert.deepEqual(decideAutoFolds([thread("b"), thread("a", "p", { live: true })], { a: old, b: old }, {}, 6, NOW).fold, []);
  assert.deepEqual(decideAutoFolds([thread("a", "p", { latestAttentionAt: old + 1 })], { a: old }, {}, 6, NOW).fold, []);
});

test("a project reopened by hand stays open until it is settled again", () => {
  const at = NOW - 9 * HOUR;
  const first = decideAutoFolds([thread("a")], { a: at }, {}, 6, NOW);
  assert.deepEqual(first.done, { p: at });
  assert.deepEqual(decideAutoFolds([thread("a")], { a: at }, first.done, 6, NOW + HOUR).fold, []);
  assert.deepEqual(decideAutoFolds([thread("a")], { a: NOW - 7 * HOUR }, first.done, 6, NOW).fold, ["p"]);
});

test("a project with no threads is left alone", () => {
  assert.deepEqual(decideAutoFolds([], {}, {}, 6, NOW), { fold: [], done: {} });
});
