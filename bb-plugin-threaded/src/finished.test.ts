import assert from "node:assert/strict";
import { test } from "node:test";
import { applyFinished, everOpened, markFinished, MAX_FINISHED, readerAskedLast, readFinished, seenSince, type Finished } from "./finished.ts";

type T = { id: string; status: string; isUnread?: boolean; indicator?: string; finished?: boolean };
const idle = (id: string, extra: Partial<T> = {}): T => ({ id, status: "idle", indicator: "none", ...extra });

test("a finished idle thread is marked unread, keeping one copy while bb's object stays the same", () => {
  const a = idle("thr_a");
  const b = idle("thr_b");
  const copies = new WeakMap<T, T>();
  const first = markFinished([a, b], { thr_a: 10 }, copies);
  assert.equal(first[1], b);
  assert.deepEqual(first[0], { ...a, isUnread: true, finished: true, indicator: "unread-success" });
  const again = markFinished([a, b], { thr_a: 10 }, copies);
  assert.equal(again[0], first[0]);
});

test("nothing changes for a working, already unread or unrecorded thread", () => {
  const list = [idle("thr_a", { status: "active" }), idle("thr_b", { isUnread: true }), idle("thr_c")];
  assert.equal(markFinished(list, { thr_a: 1, thr_b: 1 }, new WeakMap()), list);
});

test("seen means opened after the turn ended, with a little slack", () => {
  assert.equal(seenSince(10_000, null), false);
  assert.equal(seenSince(10_000, 5_000), false);
  assert.equal(seenSince(10_000, 9_999), false);
  assert.equal(seenSince(10_000, 12_000), true);
});

test("changes and stored values", () => {
  let finished: Finished = {};
  finished = applyFinished(finished, { kind: "set", id: "thr_a", at: 5 });
  assert.deepEqual(finished, { thr_a: 5 });
  assert.equal(applyFinished(finished, { kind: "clear", id: "thr_b" }), finished);
  assert.deepEqual(applyFinished(finished, { kind: "clear", id: "thr_a" }), {});
  assert.deepEqual(readFinished({ thr_a: 1, bad: 2, thr_b: "x" }), { thr_a: 1 });
  assert.deepEqual(readFinished([1]), {});
});

test("past the cap the newest finished turns are kept", () => {
  const full: Finished = {};
  for (let i = 0; i < MAX_FINISHED; i += 1) full[`thr_a${i}`] = 1000 + i;
  const next = applyFinished(full, { kind: "set", id: "thr_new", at: 999_999 });
  assert.equal(Object.keys(next).length, MAX_FINISHED);
  assert.equal(next.thr_new, 999_999);
  assert.equal(next.thr_a0, undefined);
});

test("BB's read stamp at the first turn request is not the reader opening the thread", () => {
  assert.equal(everOpened(1000, 1015), false);
  assert.equal(everOpened(1000, null), false);
  assert.equal(everOpened(1000, 1000 + 60_000), true);
  // A scan created at 0 whose first turn was asked for 10 s later, stamped 3 ms after that (2026-11-27).
  assert.equal(everOpened(10_036, 10_039), false);
});

test("a child's turn is the reader's only when they prompted it last", () => {
  const asked = (initiator: string, source = "tell") => ({ type: "client/turn/requested", data: { initiator, source } });
  const question = (status: string) => ({ type: "system/interaction/lifecycle", data: { interaction: { status } } });
  assert.equal(readerAskedLast([asked("user"), asked("agent")]), true);
  assert.equal(readerAskedLast([asked("agent"), asked("user")]), false);
  // bb telling it a child completed continues whoever asked before.
  assert.equal(readerAskedLast([asked("system"), asked("user"), asked("agent")]), true);
  assert.equal(readerAskedLast([asked("system"), asked("agent"), asked("user")]), false);
  assert.equal(readerAskedLast([asked("user", "spawn")]), false);
  assert.equal(readerAskedLast([question("resolved"), asked("agent")]), true);
  assert.equal(readerAskedLast([question("pending"), asked("agent")]), false);
  assert.equal(readerAskedLast([]), false);
});
