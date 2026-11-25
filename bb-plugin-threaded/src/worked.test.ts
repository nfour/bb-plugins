import assert from "node:assert/strict";
import { test } from "node:test";
import { activityAt, applyWorked, applyWorkedPush, markWorked, MAX_WORKED, readWorked } from "./worked.ts";

test("opening a thread is not activity", () => {
  const thread = { id: "thr_a", createdAt: 100, updatedAt: 900, lastReadAt: 900, latestAttentionAt: 200 };
  assert.equal(activityAt(thread), 200);
  assert.equal(activityAt({ ...thread, workedAt: 500 }), 500);
  assert.equal(activityAt({ ...thread, lastReadAt: 300 }), 900);
  assert.equal(activityAt({ id: "thr_b", createdAt: 50 }), 50);
});

test("turn times only move forward and copies are kept", () => {
  const worked = readWorked({ thr_a: 10, bad: 3, thr_b: "x" });
  assert.deepEqual(worked, { thr_a: 10 });
  assert.equal(applyWorked(worked, { id: "thr_a", at: 5 }), worked);
  assert.deepEqual(applyWorked(worked, { id: "thr_a", at: 20 }), { thr_a: 20 });
  const threads = [{ id: "thr_a" }, { id: "thr_c" }];
  const copies = new WeakMap();
  const once = markWorked(threads, worked, copies);
  assert.equal(once[0]?.workedAt, 10);
  assert.equal(once[1], threads[1]);
  assert.equal(markWorked(threads, worked, copies)[0], once[0]);
  assert.equal(markWorked(threads, { thr_a: 0 }, copies), threads);
});

test("past the cap the newest turn times are kept", () => {
  const full: Record<string, number> = {};
  for (let i = 0; i < MAX_WORKED; i += 1) full[`thr_a${i}`] = 1000 + i;
  const next = applyWorked(full, { id: "thr_new", at: 999_999 });
  assert.equal(Object.keys(next).length, MAX_WORKED);
  assert.equal(next.thr_new, 999_999);
  assert.equal(next.thr_a0, undefined);
});

test("a batch of looked-up times only moves times forward, and changes nothing when nothing is newer", () => {
  const worked = { thr_a: 10 };
  assert.deepEqual(applyWorkedPush(worked, { times: { thr_a: 5, thr_b: 7 } }), { thr_a: 10, thr_b: 7 });
  assert.equal(applyWorkedPush(worked, { times: { thr_a: 5 } }), worked);
  assert.deepEqual(applyWorkedPush(worked, { id: "thr_a", at: 12 }), { thr_a: 12 });
});
