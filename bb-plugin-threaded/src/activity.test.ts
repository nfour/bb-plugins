import assert from "node:assert/strict";
import { test } from "node:test";
import { activityAt } from "./activity.ts";

test("opening a thread is not activity", () => {
  const thread = { createdAt: 100, updatedAt: 900, lastReadAt: 900, latestAttentionAt: 200 };
  assert.equal(activityAt(thread), 200);
  assert.equal(activityAt({ ...thread, lastReadAt: 300 }), 900);
});

test("a status change counts, so a turn that ended quietly still moves the time", () => {
  const thread = { createdAt: 100, updatedAt: 900, lastReadAt: 900, latestAttentionAt: 200, experimental_statusChangedAt: 500 };
  assert.equal(activityAt(thread), 500);
  assert.equal(activityAt({ ...thread, latestAttentionAt: 700 }), 700);
});

test("creation when nothing else is known, including hosts without status times", () => {
  assert.equal(activityAt({ createdAt: 50 }), 50);
  assert.equal(activityAt({ createdAt: 50, experimental_statusChangedAt: 0 }), 50);
});

test("reading a thread later does not move it in Recent order", () => {
  const quiet = { createdAt: 10, updatedAt: 5000, lastReadAt: 5000, experimental_statusChangedAt: 100 };
  const busy = { createdAt: 10, updatedAt: 300, lastReadAt: 250, experimental_statusChangedAt: 300 };
  assert.ok(activityAt(busy) > activityAt(quiet));
});
