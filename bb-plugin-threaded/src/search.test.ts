import assert from "node:assert/strict";
import { test } from "node:test";
import { searchIds } from "./search.ts";

const projects = [{ id: "p", name: "Plugins" }, { id: "q", name: "Bots" }];
const thread = (id: string, displayTitle: string, parentThreadId: string | null = null, projectId = "p", branchName: string | null = null) => ({ id, displayTitle, parentThreadId, projectId, environment: { branchName, name: null } });
const threads = [thread("a", "Reply Style"), thread("b", "Fix the tree", "a"), thread("c", "News run", null, "q", "feature/daily"), thread("d", "Loop", "e"), thread("e", "Loop parent", "d")];

test("a blank search keeps everything", () => {
  assert.equal(searchIds(threads, projects, "   "), null);
});

test("it ignores case and needs every word", () => {
  assert.deepEqual([...searchIds(threads, projects, "NEWS daily")!], ["c"]);
  assert.equal(searchIds(threads, projects, "news reply")!.size, 0);
});

test("branch and project names count", () => {
  assert.deepEqual([...searchIds(threads, projects, "feature")!], ["c"]);
  assert.ok(searchIds(threads, projects, "bots")!.has("c"));
});

test("a match keeps its parents, not its siblings or children", () => {
  assert.deepEqual([...searchIds(threads, projects, "tree")!].sort(), ["a", "b"]);
  assert.deepEqual([...searchIds(threads, projects, "reply")!], ["a"]);
});

test("a parent loop does not hang", () => {
  assert.deepEqual([...searchIds(threads, projects, "loop parent")!].sort(), ["d", "e"]);
});
