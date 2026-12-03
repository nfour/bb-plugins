import assert from "node:assert/strict";
import { test } from "node:test";
import { atEnd, formatSpan, isPendingInteraction, isWorking, latestThought, mayChangeThought, threadOf, timingParts, type Page, type PageRow } from "./model.ts";

const T = "thr_a";

test("isWorking: a turn that is going or about to, nothing else", () => {
  for (const status of ["active", "starting", "stopping", "pending"]) assert.equal(isWorking(status), true, status);
  for (const status of ["idle", "error", ""]) assert.equal(isWorking(status), false, status);
});

test("threadOf: the thread a row id starts with", () => {
  assert.equal(threadOf(`${T}:op:reasoning:x`), T);
  assert.equal(threadOf("nocolon"), null);
  assert.equal(threadOf(":lead"), null);
});

test("atEnd: within the slack of the end", () => {
  assert.equal(atEnd({ scrollTop: 100, clientHeight: 300, scrollHeight: 400 }), true);
  assert.equal(atEnd({ scrollTop: 97, clientHeight: 300, scrollHeight: 400 }), true);
  assert.equal(atEnd({ scrollTop: 50, clientHeight: 300, scrollHeight: 400 }), false);
});

const thoughtRow = (n: number, turn: string | null, detail: string | null): PageRow => ({ id: `${T}:op:reasoning:i${n}`, kind: "system", operationKind: "reasoning", turnId: turn, detail });
const workRow = (n: number, turn: string | null): PageRow => ({ id: `${T}:command:i${n}`, kind: "work", turnId: turn });
const pageOf = (rows: PageRow[], activeThinking: Page["activeThinking"] = null): Page => ({ rows, activeThinking });

test("latestThought: the streaming thought wins once it has text", () => {
  const rows = [thoughtRow(1, "t1", "older"), workRow(2, "t1")];
  assert.deepEqual(latestThought(pageOf(rows, { id: "live-id", text: "  streaming now " })), { key: "live-id", text: "streaming now", startedAt: null, endedAt: null });
});

test("latestThought: a streaming thought with no text yet leaves the last row's text in place", () => {
  const rows = [thoughtRow(1, "t1", "older"), workRow(2, "t1")];
  assert.deepEqual(latestThought(pageOf(rows, { id: "live-id", text: "  " })), { key: rows[0].id, text: "older", startedAt: null, endedAt: null });
});

test("latestThought: the last thinking row of the newest turn that has text", () => {
  const rows = [thoughtRow(1, "t1", "first"), workRow(2, "t1"), thoughtRow(3, "t1", "second"), workRow(4, "t1"), thoughtRow(5, "t1", "  ")];
  assert.deepEqual(latestThought(pageOf(rows)), { key: rows[2].id, text: "second", startedAt: null, endedAt: null });
});

test("latestThought: a thought of an earlier turn is not shown for the new turn", () => {
  const rows = [thoughtRow(1, "t1", "old turn"), workRow(2, "t2")];
  assert.equal(latestThought(pageOf(rows)), null);
});

test("latestThought: no turn on the page, no rows, or only empty thoughts", () => {
  assert.equal(latestThought(pageOf([])), null);
  assert.equal(latestThought(pageOf([thoughtRow(1, null, "no turn")])), null);
  assert.equal(latestThought(pageOf([thoughtRow(1, "t1", null), workRow(2, "t1")])), null);
});

test("latestThought: other system rows are not thoughts", () => {
  const other: PageRow = { id: `${T}:op:warning:1`, kind: "system", operationKind: "warning", turnId: "t1", detail: "careful" };
  assert.equal(latestThought(pageOf([other])), null);
});

test("mayChangeThought: reasoning, item, turn and status signals; not other events", () => {
  assert.equal(mayChangeThought(["status-changed"], undefined), true);
  assert.equal(mayChangeThought(["history-rewritten"], undefined), true);
  assert.equal(mayChangeThought(["events-appended"], undefined), true);
  assert.equal(mayChangeThought(["events-appended"], ["item/reasoning/textDelta"]), true);
  assert.equal(mayChangeThought(["events-appended"], ["item/completed"]), true);
  assert.equal(mayChangeThought(["events-appended"], ["turn/started"]), true);
  assert.equal(mayChangeThought(["events-appended"], ["item/agentMessage/delta", "thread/tokenUsage/updated"]), false);
  assert.equal(mayChangeThought(["title-changed"], undefined), false);
  assert.equal(mayChangeThought(["read-state-changed", "tabs-changed"], undefined), false);
});

test("latestThought: carries when the thought began and ended", () => {
  const row = { ...thoughtRow(1, "t1", "done"), startedAt: 1000, completedAt: 6000 };
  assert.deepEqual(latestThought(pageOf([row])), { key: row.id, text: "done", startedAt: 1000, endedAt: 6000 });
  const live = latestThought(pageOf([row], { id: "live-id", text: "now", startedAt: 9000 }));
  assert.deepEqual(live, { key: "live-id", text: "now", startedAt: 9000, endedAt: null });
});

test("formatSpan: under a second, seconds, minutes, hours", () => {
  assert.equal(formatSpan(0), "<1s");
  assert.equal(formatSpan(999), "<1s");
  assert.equal(formatSpan(42_900), "42s");
  assert.equal(formatSpan(185_000), "3m 05s");
  assert.equal(formatSpan(3_720_000), "1h 02m");
  assert.equal(formatSpan(-5), "<1s");
});

test("timingParts: time so far while streaming; span and age once over; nothing without a start", () => {
  assert.deepEqual(timingParts({ startedAt: 1000, endedAt: null }, 13_000), { span: "12s", ago: null });
  assert.deepEqual(timingParts({ startedAt: 1000, endedAt: 6000 }, 41_000), { span: "5s", ago: "40s ago" });
  assert.equal(timingParts({ startedAt: null, endedAt: null }, 41_000), null);
});

const questionRow = (n: number, turn: string | null, lifecycle: string): PageRow => ({ id: `${T}:question:i${n}`, kind: "work", workKind: "question", turnId: turn, lifecycle });

test("isPendingInteraction: open questions, approvals and forms, and calls waiting for approval", () => {
  assert.ok(isPendingInteraction(questionRow(1, "t1", "pending")));
  assert.ok(!isPendingInteraction(questionRow(1, "t1", "answered")));
  assert.ok(!isPendingInteraction(questionRow(1, "t1", "resolving")));
  assert.ok(isPendingInteraction({ id: "a", kind: "work", workKind: "approval", status: "pending" }));
  assert.ok(isPendingInteraction({ id: "a", kind: "work", workKind: "command", approvalStatus: "waiting_for_approval" }));
  assert.ok(!isPendingInteraction({ id: "a", kind: "work", workKind: "command", status: "pending" }));
  assert.ok(!isPendingInteraction({ id: "a", kind: "system", workKind: "question", lifecycle: "pending" }));
});

test("latestThought: no box while the newest turn waits on a question; an old turn's open question does not count", () => {
  const rows = [thoughtRow(1, "t1", "thinking"), questionRow(1, "t1", "pending")];
  assert.equal(latestThought(pageOf(rows)), null);
  assert.equal(latestThought(pageOf(rows, { id: "live", text: "streaming", startedAt: 1 })), null);
  assert.equal(latestThought(pageOf([...rows.slice(0, 1), questionRow(1, "t1", "answered")]))?.text, "thinking");
  // A question that never closed in an earlier turn does not hide the next turn's thinking.
  assert.equal(latestThought(pageOf([questionRow(1, "t0", "pending"), thoughtRow(2, "t1", "next")]))?.text, "next");
});

test("mayChangeThought: a question or an approval opening or closing", () => {
  assert.ok(mayChangeThought(["interactions-changed"], undefined));
  assert.ok(mayChangeThought(["events-appended"], ["system/userQuestion/lifecycle"]));
  assert.ok(mayChangeThought(["events-appended"], ["system/permissionGrant/lifecycle"]));
  assert.ok(!mayChangeThought(["events-appended"], ["thread/name/updated"]));
});
