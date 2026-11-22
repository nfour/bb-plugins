import assert from "node:assert/strict";
import { test } from "node:test";
import { changeOf, readEffects, resolveDrop, stepDrop, type DropContext, type DropThread } from "./drop.ts";
import type { Item } from "./layout.ts";

const header = (kind: "project", projectId: string): Item => ({ kind, key: `p:${projectId}`, foldKey: `p:${projectId}`, projectId, title: projectId, color: null, count: 1, folded: false, foldedByDefault: false });
const section = (name: "pinned" | "active" | "settled" | "working"): Item => ({ kind: "section", key: `s:${name}`, foldKey: `s:${name}`, section: name, count: 1, folded: false, foldedByDefault: false });
const row = (id: string, depth = 1): Item => ({ kind: "row", key: `r:${id}`, id, depth, foldKey: null, folded: false, urgent: null });
const superHeader: Item = { kind: "super", key: "super", foldKey: "p:super", count: 1, folded: false, foldedByDefault: false };

const thread = (id: string, over: Partial<DropThread> = {}): DropThread => ({ id, projectId: "a", parentThreadId: null, isPinned: false, status: "idle", ...over });
const context = (threads: DropThread[], over: Partial<DropContext> = {}): DropContext => {
  const map = new Map(threads.map((item) => [item.id, item]));
  return { thread: (id) => map.get(id), settled: {}, superPins: [], projectOrder: [], manual: true, ...over };
};

//  0 super  1 s1  2 project a  3 Pinned  4 p1  5 p2  6 Active  7 x  8 x-child  9 y  10 z  11 Settled  12 old  13 project b  14 Active  15 other
const items: Item[] = [superHeader, row("s1"), header("project", "a"), section("pinned"), row("p1"), row("p2"), section("active"), row("x"), row("kid", 2), row("y"), row("z"), section("settled"), row("old"), header("project", "b"), section("active"), row("other")];
const all = [
  thread("s1"),
  thread("p1", { isPinned: true }),
  thread("p2", { isPinned: true }),
  thread("x"),
  thread("kid", { parentThreadId: "x" }),
  thread("y"),
  thread("z"),
  thread("old"),
  thread("other", { projectId: "b" }),
];
const base = context(all, { superPins: ["s1"], settled: { old: 5 } });

test("an edge of an Active row reorders the whole section", () => {
  assert.deepEqual(resolveDrop(items, 10, 7, 0.1, base), { index: 7, edge: "before", effects: [{ do: "order", projectId: "a", ids: ["z", "x", "y"] }] });
});

test("the middle of a row nests, unless that would make a loop", () => {
  assert.deepEqual(resolveDrop(items, 9, 10, 0.5, base)?.effects, [{ do: "parent", id: "y", parent: "z" }]);
  assert.equal(resolveDrop(items, 7, 8, 0.5, base), null);
});

test("a thread cannot be nested or placed in another project", () => {
  assert.equal(resolveDrop(items, 9, 15, 0.5, base), null);
  assert.equal(resolveDrop(items, 9, 15, 0.1, base), null);
  assert.equal(resolveDrop(items, 9, 14, 0.5, base), null);
});

test("section headers pin, settle and bring back", () => {
  assert.deepEqual(resolveDrop(items, 9, 3, 0.5, base)?.effects, [{ do: "pin", id: "y", on: true }]);
  assert.deepEqual(resolveDrop(items, 9, 11, 0.5, base)?.effects, [{ do: "settle", id: "y", on: true }]);
  assert.deepEqual(resolveDrop(items, 12, 6, 0.5, base)?.effects, [{ do: "settle", id: "old", on: false }]);
  assert.deepEqual(resolveDrop(items, 4, 6, 0.5, base)?.effects, [{ do: "pin", id: "p1", on: false }]);
});

test("a child dropped on the Active header leaves its parent", () => {
  assert.deepEqual(resolveDrop(items, 8, 6, 0.5, base)?.effects, [{ do: "parent", id: "kid", parent: null }]);
});

test("a working thread cannot be put in Active or Working", () => {
  const busy = context([...all.filter((item) => item.id !== "y"), thread("y", { status: "active" })], { superPins: ["s1"] });
  assert.equal(resolveDrop(items, 9, 6, 0.5, busy), null);
});

test("Super Pins take a thread at the end or between rows, and a section takes it back", () => {
  assert.deepEqual(resolveDrop(items, 9, 0, 0.5, base)?.effects, [{ do: "super", ids: ["s1", "y"] }]);
  assert.deepEqual(resolveDrop(items, 9, 1, 0.1, base)?.effects, [{ do: "super", ids: ["y", "s1"] }]);
  assert.deepEqual(resolveDrop(items, 1, 6, 0.5, base)?.effects, [{ do: "super", ids: [] }]);
});

test("a pinned row moves through bb's order with its neighbours", () => {
  assert.deepEqual(resolveDrop(items, 5, 4, 0.1, base)?.effects, [{ do: "pinOrder", id: "p2", previous: null, next: "p1" }]);
});

test("in a sorted Active a drop keeps the sort: no position is saved", () => {
  assert.equal(resolveDrop(items, 10, 7, 0.1, { ...base, manual: false }), null);
});

test("projects reorder among themselves and keep the ones not shown", () => {
  assert.deepEqual(resolveDrop(items, 13, 2, 0.2, { ...base, projectOrder: ["gone", "a"] })?.effects, [{ do: "projects", ids: ["b", "a", "gone"] }]);
  assert.equal(resolveDrop(items, 13, 7, 0.2, base), null);
});

test("Alt+arrow skips children and stops at the group's ends", () => {
  assert.deepEqual(stepDrop(items, 9, -1, base)?.effects, [{ do: "order", projectId: "a", ids: ["y", "x", "z"] }]);
  assert.equal(stepDrop(items, 7, -1, base), null);
  assert.equal(stepDrop(items, 8, -1, base), null);
});

test("only saved effects change the store at once", () => {
  assert.deepEqual(changeOf({ do: "settle", id: "x", on: true }, 9), { kind: "settle", id: "x", at: 9 });
  assert.equal(changeOf({ do: "pin", id: "x", on: true }, 9), null);
});

test("the backend refuses malformed effects", () => {
  assert.throws(() => readEffects([]));
  assert.throws(() => readEffects([{ do: "drop-table" }]));
  assert.throws(() => readEffects([{ do: "order", projectId: "../x", ids: [] }]));
  assert.throws(() => readEffects([{ do: "pin", id: "x", on: "yes" }]));
  assert.deepEqual(readEffects([{ do: "parent", id: "x", parent: null, extra: 1 }]), [{ do: "parent", id: "x", parent: null }]);
});
