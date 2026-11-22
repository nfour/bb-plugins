import assert from "node:assert/strict";
import { test } from "node:test";
import { iconMime, monogram } from "./icons.ts";
import { MAX_PARENT_CHOICES, parentCandidates, type ParentThread } from "./parents.ts";

const thread = (id: string, createdAt: number, extra: Partial<ParentThread> = {}): ParentThread => ({
  id,
  projectId: "p",
  parentThreadId: null,
  isArchived: false,
  isHidden: false,
  createdAt,
  ...extra,
});
const ids = (list: ParentThread[]) => list.map((item) => item.id);

test("a thread cannot sit under itself or anything below it", () => {
  const all = [thread("a", 1), thread("kid", 2, { parentThreadId: "a" }), thread("grand", 3, { parentThreadId: "kid" }), thread("b", 4)];
  assert.deepEqual(ids(parentCandidates(all, "a")), ["b"]);
});

test("other projects, archived and removed threads are left out; newest first", () => {
  const all = [thread("a", 1), thread("b", 2), thread("c", 3), thread("x", 9, { projectId: "q" }), thread("old", 8, { isArchived: true }), thread("off", 7, { isHidden: true })];
  assert.deepEqual(ids(parentCandidates(all, "a")), ["c", "b"]);
});

test("the current parent stays listed past the limit", () => {
  const many = Array.from({ length: MAX_PARENT_CHOICES + 5 }, (_, index) => thread(`n${index}`, 100 + index));
  const all = [thread("old", 1), thread("me", 2, { parentThreadId: "old" }), ...many];
  const list = ids(parentCandidates(all, "me"));
  assert.equal(list.length, MAX_PARENT_CHOICES);
  assert.ok(list.includes("old"));
});

test("a parent loop in the data does not hang", () => {
  const all = [thread("a", 1, { parentThreadId: "b" }), thread("b", 2, { parentThreadId: "a" }), thread("c", 3)];
  assert.deepEqual(ids(parentCandidates(all, "c")), ["b", "a"]);
});

test("monogram skips shared words", () => {
  assert.equal(monogram("bb-plugin-tasks"), "T");
  assert.equal(monogram("@scope/fooBar"), "F");
  assert.equal(monogram("bb"), "B");
  assert.equal(monogram("---"), "#");
});

test("icon types come from the extension", () => {
  assert.equal(iconMime("a/b.SVG"), "image/svg+xml");
  assert.equal(iconMime("x.bin"), "application/octet-stream");
});
