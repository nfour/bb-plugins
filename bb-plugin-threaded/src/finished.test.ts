import assert from "node:assert/strict";
import { test } from "node:test";
import { applyFinished, everOpened, markFinished, readerStarted, MAX_FINISHED, readFinished, seenSince, type Finished } from "./finished.ts";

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
  assert.equal(seenSince(10_000, 8_000), true);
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

test("BB's read stamp at creation is not the reader opening the thread", () => {
  assert.equal(everOpened(1000, 1046), false);
  assert.equal(everOpened(1000, null), false);
  assert.equal(everOpened(1000, 1000 + 60_000), true);
});

test("only a run the reader started counts: automations, other plugins and threads do not", () => {
  const user = { data: { initiator: "user", source: "tell" } };
  const automation = { data: { initiator: "user", source: "tell", originPluginId: "automations" } };
  const fromThread = { data: { initiator: "agent", senderThreadId: "thr_abc" } };
  const childDone = { data: { initiator: "system", systemMessageKind: "child-completed" } };
  assert.equal(readerStarted([user]), true);
  assert.equal(readerStarted([childDone, user]), true);
  assert.equal(readerStarted([childDone, automation, user]), false);
  assert.equal(readerStarted([fromThread]), false);
  assert.equal(readerStarted([childDone]), false);
  assert.equal(readerStarted([]), false);
});
