import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_WAIT_MS, QUIET_MS, RETRY_MS, watchLatest } from "./latest.ts";
import type { Page, Thought } from "./model.ts";

type Callback = (event: { changes: string[]; metadata?: { eventTypes?: string[] } }) => void;

const page = (text: string): Page => ({
  rows: [{ id: "thr:op:reasoning:1", kind: "system", operationKind: "reasoning", turnId: "t1", detail: text }],
  activeThinking: null,
});

/** A fake SDK whose `timeline` answers from `pages` (or fails while `fail` is set) and whose `subscribe` keeps the callback. */
function fake() {
  let callback: Callback | null = null;
  let unsubscribed = 0;
  const calls: Record<string, unknown>[] = [];
  const state = { text: "first", fail: false };
  const sdk = {
    subscribe: (args: { callback: Callback }) => {
      callback = args.callback;
      return () => void unsubscribed++;
    },
    threads: {
      timeline: async (args: Record<string, unknown>) => {
        calls.push(args);
        if (state.fail) throw new Error("down");
        return page(state.text);
      },
    },
  };
  return { sdk: sdk as never, state, calls, emit: (event: Parameters<Callback>[0]) => callback?.(event), unsubscribed: () => unsubscribed };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

test("becoming active reads the newest segment once, in full", async () => {
  const f = fake();
  const seen: (Thought | null)[] = [];
  const watch = watchLatest(f.sdk, "thr", (thought) => seen.push(thought));
  watch.setActive(true);
  await flush();
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].segmentLimit, "1");
  assert.equal("deferContent" in f.calls[0], false);
  assert.deepEqual(seen, [{ key: "thr:op:reasoning:1", text: "first", startedAt: null, endedAt: null }]);
  watch.stop();
});

test("a burst of reasoning signals is read once, after the quiet time", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const f = fake();
  const watch = watchLatest(f.sdk, "thr", () => {});
  watch.setActive(true);
  await flush();
  f.calls.length = 0;
  // Four signals 125 ms apart: 375 ms in all, inside MAX_WAIT_MS, with a gap shorter than QUIET_MS each time.
  for (let i = 0; i < 4; i++) {
    f.emit({ changes: ["events-appended"], metadata: { eventTypes: ["item/reasoning/textDelta"] } });
    t.mock.timers.tick(QUIET_MS / 2);
  }
  assert.equal(f.calls.length, 0);
  t.mock.timers.tick(QUIET_MS);
  await flush();
  assert.equal(f.calls.length, 1);
  watch.stop();
});

test("a stream that never pauses is still read by MAX_WAIT_MS", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const f = fake();
  const watch = watchLatest(f.sdk, "thr", () => {});
  watch.setActive(true);
  await flush();
  f.calls.length = 0;
  for (let at = 0; at < MAX_WAIT_MS + 100; at += 100) {
    f.emit({ changes: ["events-appended"], metadata: { eventTypes: ["item/reasoning/textDelta"] } });
    t.mock.timers.tick(100);
    await flush();
  }
  assert.ok(f.calls.length >= 1);
  watch.stop();
});

test("signals that cannot change a thought read nothing", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const f = fake();
  const watch = watchLatest(f.sdk, "thr", () => {});
  watch.setActive(true);
  await flush();
  f.calls.length = 0;
  f.emit({ changes: ["title-changed"] });
  f.emit({ changes: ["events-appended"], metadata: { eventTypes: ["item/agentMessage/delta"] } });
  t.mock.timers.tick(5000);
  await flush();
  assert.equal(f.calls.length, 0);
  watch.stop();
});

test("while inactive nothing is read, and becoming active reads once for what was missed", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const f = fake();
  const watch = watchLatest(f.sdk, "thr", () => {});
  watch.setActive(true);
  await flush();
  watch.setActive(false);
  f.calls.length = 0;
  f.emit({ changes: ["status-changed"] });
  f.emit({ changes: ["status-changed"] });
  t.mock.timers.tick(5000);
  await flush();
  assert.equal(f.calls.length, 0);
  watch.setActive(true);
  await flush();
  assert.equal(f.calls.length, 1);
  // Nothing missed since: becoming active again reads nothing.
  watch.setActive(false);
  watch.setActive(true);
  await flush();
  assert.equal(f.calls.length, 1);
  watch.stop();
});

test("a failed read is tried again after RETRY_MS", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const f = fake();
  f.state.fail = true;
  const seen: (Thought | null)[] = [];
  const watch = watchLatest(f.sdk, "thr", (thought) => seen.push(thought));
  watch.setActive(true);
  await flush();
  assert.equal(f.calls.length, 1);
  f.state.fail = false;
  t.mock.timers.tick(RETRY_MS - 1);
  await flush();
  assert.equal(f.calls.length, 1);
  t.mock.timers.tick(1);
  await flush();
  assert.equal(f.calls.length, 2);
  assert.equal(seen.length, 1);
  watch.stop();
});

test("stop unsubscribes, cancels the timer and drops a read in flight", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const f = fake();
  const seen: (Thought | null)[] = [];
  const watch = watchLatest(f.sdk, "thr", (thought) => seen.push(thought));
  watch.setActive(true);
  watch.stop();
  await flush();
  assert.equal(seen.length, 0);
  assert.equal(f.unsubscribed(), 1);
  f.emit({ changes: ["status-changed"] });
  t.mock.timers.tick(5000);
  await flush();
  assert.equal(f.calls.length, 1);
});

