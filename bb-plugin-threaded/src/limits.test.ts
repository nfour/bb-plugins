import assert from "node:assert/strict";
import { test } from "node:test";
import { continueTime, limitFromEvents, nextWallClock, type LimitEvent } from "./limits.ts";

const at = Date.UTC(2026, 10, 21, 12);
const error = (seq: number, data: LimitEvent["data"], type = "provider/error"): LimitEvent => ({ seq, type, createdAt: at, data });

test("a failure in the limit category is a limit", () => {
  assert.deepEqual(limitFromEvents([error(2, { message: "Stopped", errorInfo: { category: "rate-limit" } })]), { message: "Stopped", resetsAt: null });
});

test("words count only when the category says nothing", () => {
  assert.ok(limitFromEvents([error(1, { message: "Usage limit reached" })]));
  assert.equal(limitFromEvents([error(1, { message: "Usage limit reached", errorInfo: { category: "auth" } })]), null);
  assert.equal(limitFromEvents([error(1, { message: "Disk full" })]), null);
});

test("a later turn ends the limit, and an error bb will retry is not one", () => {
  assert.equal(limitFromEvents([error(1, { message: "rate limit" }), { seq: 2, type: "turn/started", createdAt: at }]), null);
  assert.equal(limitFromEvents([error(1, { message: "rate limit", willRetry: true })]), null);
  assert.ok(limitFromEvents([error(1, { message: "rate limit" }), { seq: 2, type: "turn/completed", createdAt: at, data: { status: "failed" } }]));
  assert.equal(limitFromEvents([error(1, { message: "rate limit" }), { seq: 2, type: "turn/completed", createdAt: at, data: { status: "completed" } }]), null);
});

test("blocked windows give the latest reset", () => {
  const windows: LimitEvent = { seq: 2, type: "provider/rateLimits/updated", createdAt: at, data: { rateLimits: { windows: [{ status: "blocked", resetsAtMs: at + 5 }, { status: "blocked", resetsAtMs: at + 9 }, { status: "ok", resetsAtMs: at + 99 }] } } };
  assert.equal(limitFromEvents([error(1, { message: "rate limit" }), windows])?.resetsAt, at + 9);
});

test("a reset named in the message is read in its time zone", () => {
  const found = limitFromEvents([error(1, { message: "Usage limit, resets 3pm (UTC)" })]);
  assert.equal(found?.resetsAt, Date.UTC(2026, 10, 21, 15));
  assert.equal(limitFromEvents([error(1, { message: "Usage limit, resets 3pm (Nowhere/Land)" })])?.resetsAt, null);
});

test("the next wall clock rolls to tomorrow and honours the zone", () => {
  assert.equal(nextWallClock(9, 0, "UTC", at), Date.UTC(2026, 10, 22, 9));
  assert.equal(nextWallClock(9, 0, "Asia/Tokyo", Date.UTC(2026, 10, 21, 12)), Date.UTC(2026, 10, 22, 0));
});

test("a time a clock change skips moves to the next day", () => {
  const before = Date.UTC(2026, 2, 8, 7);
  assert.equal(nextWallClock(2, 30, "America/New_York", before), Date.UTC(2026, 2, 9, 6, 30));
});

test("continue waits past the reset but never lands in the past", () => {
  assert.equal(continueTime(at, at - 1000), at + 30_000);
  assert.equal(continueTime(at - 60_000, at), at + 1000);
});
