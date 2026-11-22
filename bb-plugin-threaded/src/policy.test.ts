import assert from "node:assert/strict";
import { test } from "node:test";
import { decidePolicy, readPullRequest, type PolicyPullRequest, type PolicyState, type PolicyThread } from "./policy.ts";

const DAY = 24 * 60 * 60 * 1000;
const NOW = 100 * DAY;
const thread = (id: string, over: Partial<PolicyThread> = {}): PolicyThread => ({ id, parentThreadId: null, isPinned: false, live: false, createdAt: 0, updatedAt: 0, latestAttentionAt: 0, environmentId: null, ...over });
const state = (over: Partial<PolicyState> = {}): PolicyState => ({ settled: {}, auto: [], kept: {}, superPins: [], ...over });
const quiet = { onMerge: false, afterDays: 14 };
const merge = { onMerge: true, afterDays: null };
const prs = (row: PolicyPullRequest) => new Map([["e", row]]);

test("the quiet rule settles only what has been quiet long enough", () => {
  const threads = [thread("old", { updatedAt: NOW - 20 * DAY }), thread("new", { updatedAt: NOW - 2 * DAY })];
  assert.deepEqual(decidePolicy(threads, state(), new Map(), quiet, NOW, false), { settle: ["old"], unsettle: [] });
});

test("pinned, super-pinned and live threads are never settled, nor a parent with a live child", () => {
  const threads = [thread("pin", { isPinned: true }), thread("sup"), thread("run", { live: true }), thread("parent"), thread("kid", { parentThreadId: "parent", live: true })];
  assert.deepEqual(decidePolicy(threads, state({ superPins: ["sup"] }), new Map(), quiet, NOW, false).settle, []);
});

test("a child is never decided on its own", () => {
  const threads = [thread("parent", { updatedAt: NOW }), thread("kid", { parentThreadId: "parent" })];
  assert.deepEqual(decidePolicy(threads, state(), new Map(), quiet, NOW, false).settle, []);
});

test("a merged pull request settles only when it finished after the last work", () => {
  const base = { environmentId: "e", updatedAt: 50 };
  const after: PolicyPullRequest = { outcome: "available", state: "merged", updatedAt: 60 };
  const before: PolicyPullRequest = { outcome: "available", state: "merged", updatedAt: 40 };
  assert.deepEqual(decidePolicy([thread("a", base)], state(), prs(after), merge, NOW, false).settle, ["a"]);
  assert.deepEqual(decidePolicy([thread("a", base)], state(), prs(before), merge, NOW, false).settle, []);
});

test("an open pull request blocks the quiet rule, and an unknown one changes nothing", () => {
  const base = { environmentId: "e", updatedAt: 0 };
  assert.deepEqual(decidePolicy([thread("a", base)], state(), prs({ outcome: "available", state: "open", updatedAt: 1 }), quiet, NOW, false).settle, []);
  assert.deepEqual(decidePolicy([thread("a", base)], state(), prs({ outcome: "unknown" }), quiet, NOW, false).settle, []);
  assert.deepEqual(decidePolicy([thread("a", base)], state({ settled: { a: 1 }, auto: ["a"] }), prs({ outcome: "unknown" }), { onMerge: false, afterDays: null }, NOW, true).unsettle, []);
});

test("the reader's own settle is never undone", () => {
  assert.deepEqual(decidePolicy([thread("a", { live: true })], state({ settled: { a: 1 } }), new Map(), quiet, NOW, true), { settle: [], unsettle: [] });
});

test("a thread the reader brought back stays until something newer happens", () => {
  const kept = state({ kept: { a: 5 } });
  assert.deepEqual(decidePolicy([thread("a", { updatedAt: 3 })], kept, new Map(), quiet, NOW, false).settle, []);
  assert.deepEqual(decidePolicy([thread("a", { updatedAt: 9 })], kept, new Map(), quiet, NOW, false).settle, ["a"]);
});

test("a rule's settle comes back when work starts, or when the rules change, not on an ordinary pass", () => {
  const settled = state({ settled: { a: 1 }, auto: ["a"] });
  assert.deepEqual(decidePolicy([thread("a", { live: true })], settled, new Map(), quiet, NOW, false).unsettle, ["a"]);
  const fresh = thread("a", { updatedAt: NOW });
  assert.deepEqual(decidePolicy([fresh], settled, new Map(), quiet, NOW, false).unsettle, []);
  assert.deepEqual(decidePolicy([fresh], settled, new Map(), { onMerge: false, afterDays: null }, NOW, true).unsettle, ["a"]);
});

test("pull request rows are read defensively", () => {
  assert.deepEqual(readPullRequest({ outcome: "absent" }), { outcome: "absent" });
  assert.deepEqual(readPullRequest({ outcome: "available", pullRequest: { state: "weird" } }), { outcome: "unknown" });
  assert.equal(readPullRequest(null).outcome, "unknown");
  const bad = readPullRequest({ outcome: "available", pullRequest: { state: "merged", updatedAt: "nope" } });
  assert.ok(bad.outcome === "available" && Number.isNaN(bad.updatedAt));
});
