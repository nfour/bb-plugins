import assert from "node:assert/strict";
import { test } from "node:test";
import { demoThreads, getDemoUntil, startDemo, stopDemo } from "./demo.ts";

const thread = (id: string, status: string, parentThreadId: string | null = null) => ({ id, status, parentThreadId, isPinned: false, hasPendingInteraction: false, queuedWork: "none", latestAttentionAt: 0 }) as never;

test("Animate All shows a thread working only where that does not move it: nothing in Settled or under it as they are", () => {
  const idle = thread("a", "idle");
  const busy = thread("b", "active");
  const settled = thread("c", "idle");
  const under = thread("d", "idle", "c");
  const shown = demoThreads([idle, busy, settled, under], { c: 1 }) as readonly { id: string; status: string }[];
  assert.deepEqual(shown.map((item) => item.status), ["active", "active", "idle", "idle"]);
  assert.equal(shown[1], busy);
  assert.equal(shown[2], settled);
});

test("the preview ends by itself, and Stop ends it early", (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  startDemo(10_000, 5);
  assert.equal(getDemoUntil(), 10_005);
  context.mock.timers.tick(10_000);
  assert.equal(getDemoUntil(), 0);
  startDemo(10_000, 5);
  stopDemo();
  assert.equal(getDemoUntil(), 0);
});
