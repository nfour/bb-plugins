import assert from "node:assert/strict";
import { test } from "node:test";
import { moveSection, projectStats } from "./projectStats.ts";
import type { StoreThread } from "./store.ts";

const NOW = 1_000_000;
const thread = (id: string, extra: Record<string, unknown> = {}) =>
  ({ id, projectId: "p", parentThreadId: null, status: "idle", isArchived: false, isHidden: false, isUnread: false, hasPendingInteraction: false, createdAt: 1, updatedAt: 100, latestAttentionAt: 100, ...extra }) as unknown as StoreThread;

test("a project's card counts its own listed threads", () => {
  const stats = projectStats(
    [thread("a", { status: "active" }), thread("b", { hasPendingInteraction: true }), thread("c", { isUnread: true }), thread("d"), thread("gone", { isArchived: true }), thread("other", { projectId: "q", status: "active" })],
    "p",
    { d: 500 },
    NOW,
  );
  assert.equal(stats.total, 4);
  assert.equal(stats.working, 1);
  assert.equal(stats.waiting >= 1, true);
  assert.equal(stats.unread, 1);
  assert.equal(stats.settled, 1);
  assert.equal(stats.lastActive, NOW);
});

test("a project with no threads has no last activity", () => {
  assert.equal(projectStats([], "p", {}, NOW).lastActive, null);
});

test("a section moves one place and stops at the ends", () => {
  assert.deepEqual(moveSection(["a", "b", "c"], 1, -1), ["b", "a", "c"]);
  assert.deepEqual(moveSection(["a", "b", "c"], 1, 1), ["a", "c", "b"]);
  assert.deepEqual(moveSection(["a", "b"], 0, -1), ["a", "b"]);
  assert.deepEqual(moveSection(["a", "b"], 1, 1), ["a", "b"]);
});
