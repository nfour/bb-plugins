import assert from "node:assert/strict";
import { test } from "node:test";
import { changeOf, ghostOf, kindOf, readEffects, resolveDrop, rowZone, stepDrop, type DropContext, type DropThread } from "./drop.ts";
import { DRAG_KINDS, type DragKind } from "./shared.ts";
import type { Item } from "./layout.ts";

const header = (kind: "project", projectId: string): Item => ({ kind, key: `p:${projectId}`, foldKey: `p:${projectId}`, projectId, title: projectId, color: null, count: 1, folded: false, foldedByDefault: false });
const section = (name: "pinned" | "active" | "settled"): Item => ({ kind: "section", key: `s:${name}`, foldKey: `s:${name}`, section: name, count: 1, folded: false, foldedByDefault: false });
const row = (id: string, depth = 1): Item => ({ kind: "row", key: `r:${id}`, id, depth, foldKey: null, folded: false });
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

test("rows in lists without headers stay in their own list", () => {
  const bare = (id: string, list: "pinned" | "active"): Item => ({ ...row(id), bare: list }) as Item;
  const flat: Item[] = [header("project", "a"), bare("p", "pinned"), bare("x", "active"), bare("z", "active")];
  const ctx = context([thread("p", { isPinned: true }), thread("x", { status: "active" }), thread("z")]);
  assert.equal(stepDrop(flat, 2, -1, ctx), null);
  assert.deepEqual(resolveDrop(flat, 3, 2, 0.1, ctx)?.effects, [{ do: "order", projectId: "a", ids: ["z", "x"] }]);
  assert.deepEqual(resolveDrop(flat, 2, 3, 0.9, ctx)?.effects, [{ do: "order", projectId: "a", ids: ["z", "x"] }]);
  assert.deepEqual(resolveDrop(flat, 3, 1, 0.1, ctx)?.effects[0], { do: "pin", id: "z", on: true });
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
  const drop = resolveDrop(items, 10, 7, 0.1, { ...base, manual: false, sortName: "Recent" });
  assert.deepEqual(drop?.effects, []);
  assert.equal(drop?.note, "Sorted by Recent");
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

test("the ghost shows a nest one level in, and a sibling past the target's whole family", () => {
  const flat: Item[] = [header("project", "a"), section("active"), row("t"), row("c", 2), row("d", 3), row("n"), row("x")];
  assert.deepEqual(ghostOf(flat, 6, { index: 2, edge: "on", effects: [] }), { anchor: 2, place: "after", depth: 2, parent: 2 });
  assert.deepEqual(ghostOf(flat, 6, { index: 3, edge: "on", effects: [] }), { anchor: 3, place: "after", depth: 3, parent: 3 });
  assert.deepEqual(ghostOf(flat, 6, { index: 2, edge: "after", effects: [] }), { anchor: 4, place: "after", depth: 1, parent: null });
  assert.deepEqual(ghostOf(flat, 6, { index: 2, edge: "before", effects: [] }), { anchor: 2, place: "before", depth: 1, parent: null });
  assert.deepEqual(ghostOf(flat, 6, { index: 1, edge: "on", effects: [] }), { anchor: 1, place: "after", depth: 1, parent: null });
});

test("a dragged project lands past the other project's rows", () => {
  const flat: Item[] = [header("project", "a"), section("active"), row("t"), header("project", "b"), row("u")];
  assert.deepEqual(ghostOf(flat, 3, { index: 0, edge: "after", effects: [] }), { anchor: 2, place: "after", depth: 0, parent: null });
  assert.deepEqual(ghostOf(flat, 3, { index: 0, edge: "before", effects: [] }), { anchor: 0, place: "before", depth: 0, parent: null });
});

test("a child's edge places the thread beside it under the same parent", () => {
  const list: Item[] = [header("project", "a"), section("active"), row("p"), row("c1", 2), row("c2", 2), row("x")];
  const threads = [
    { id: "p", projectId: "a", parentThreadId: null, isPinned: false, status: "idle" },
    { id: "c1", projectId: "a", parentThreadId: "p", isPinned: false, status: "idle" },
    { id: "c2", projectId: "a", parentThreadId: "p", isPinned: false, status: "idle" },
    { id: "x", projectId: "a", parentThreadId: null, isPinned: false, status: "idle" },
  ];
  const known = context(threads);
  assert.deepEqual(resolveDrop(list, 5, 4, 0.1, known)?.effects, [{ do: "parent", id: "x", parent: "p" }, { do: "order", projectId: "p", ids: ["c1", "x", "c2"] }]);
  assert.deepEqual(resolveDrop(list, 4, 3, 0.1, known)?.effects, [{ do: "order", projectId: "p", ids: ["c2", "c1"] }]);
  assert.equal(resolveDrop(list, 2, 3, 0.1, known), null);
});

test("dropping on a folder files the thread, out of Pinned, Settled and its parent; Active takes it back out", () => {
  const folder: Item = { kind: "section", key: "s:fabcd", foldKey: "s:a:fabcd", section: "fabcd", count: 0, folded: false, foldedByDefault: false };
  const list: Item[] = [header("project", "a"), section("pinned"), row("p1"), section("active"), row("x"), row("kid", 2), folder, row("in"), section("settled"), row("old")];
  const threads = [thread("p1", { isPinned: true }), thread("x"), thread("kid", { parentThreadId: "x" }), thread("in"), thread("old")];
  const ctx = context(threads, { settled: { old: 5 }, filed: { in: "fabcd" } });
  assert.deepEqual(resolveDrop(list, 2, 6, 0.5, ctx)?.effects, [{ do: "pin", id: "p1", on: false }, { do: "file", id: "p1", folder: "fabcd" }]);
  assert.deepEqual(resolveDrop(list, 9, 6, 0.5, ctx)?.effects, [{ do: "settle", id: "old", on: false }, { do: "file", id: "old", folder: "fabcd" }]);
  assert.deepEqual(resolveDrop(list, 5, 6, 0.5, ctx)?.effects, [{ do: "file", id: "kid", folder: "fabcd" }, { do: "parent", id: "kid", parent: null }]);
  assert.deepEqual(resolveDrop(list, 7, 3, 0.5, ctx)?.effects, [{ do: "file", id: "in", folder: null }]);
  // Settling keeps the folder for when it wakes.
  assert.deepEqual(resolveDrop(list, 7, 8, 0.5, ctx)?.effects, [{ do: "settle", id: "in", on: true }]);
  // Reordering inside a folder saves under the folder's id.
  assert.deepEqual(resolveDrop(list, 4, 7, 0.1, ctx)?.effects, [{ do: "file", id: "x", folder: "fabcd" }, { do: "order", projectId: "fabcd", ids: ["x", "in"] }]);
  assert.deepEqual(readEffects([{ do: "file", id: "x", folder: "fabcd" }, { do: "file", id: "x", folder: null }]).length, 2);
  assert.throws(() => readEffects([{ do: "file", id: "x", folder: "active" }]));
});

test("a thread never goes under itself or anything below it, by any edge or the middle", () => {
  // p > c > g, with t a top-level neighbour.
  const list: Item[] = [header("project", "a"), section("active"), row("p"), row("c", 2), row("g", 3), row("t")];
  const known = context([thread("p"), thread("c", { parentThreadId: "p" }), thread("g", { parentThreadId: "c" }), thread("t")]);
  for (const over of [3, 4]) {
    for (const fraction of [0.05, 0.5, 0.95]) assert.equal(resolveDrop(list, 2, over, fraction, known), null, `over ${over} at ${fraction}`);
  }
  // A child still moves under its grandparent's other rows, and onto an unrelated row.
  assert.deepEqual(resolveDrop(list, 3, 5, 0.5, known)?.effects, [{ do: "parent", id: "c", parent: "t" }]);
});

test("each switched-off kind of drop is refused, and only that kind", () => {
  const off = (...kinds: DragKind[]) => ({ ...base, off: new Set(kinds) });
  const kid: Item[] = [header("project", "a"), section("active"), row("p"), row("c1", 2), row("c2", 2), row("x")];
  const kidThreads = context([thread("p"), thread("c1", { parentThreadId: "p" }), thread("c2", { parentThreadId: "p" }), thread("x")]);
  const kidOff = (...kinds: DragKind[]) => ({ ...kidThreads, off: new Set(kinds) });
  // nest: the middle of a row
  assert.ok(resolveDrop(items, 9, 10, 0.5, base));
  assert.equal(resolveDrop(items, 9, 10, 0.5, off("nest")), null);
  assert.ok(resolveDrop(items, 9, 10, 0.5, off("children", "unnest", "order", "sections", "super", "projects")));
  // children: a child's edge, joining or reordering
  assert.equal(resolveDrop(kid, 5, 4, 0.1, kidOff("children")), null);
  assert.equal(resolveDrop(kid, 4, 3, 0.1, kidOff("children")), null);
  assert.ok(resolveDrop(kid, 4, 3, 0.1, kidOff("order")));
  // unnest: a child onto the Active header, or between top-level rows
  assert.ok(resolveDrop(items, 8, 6, 0.5, base));
  assert.equal(resolveDrop(items, 8, 6, 0.5, off("unnest")), null);
  assert.equal(resolveDrop(kid, 3, 5, 0.95, kidOff("unnest")), null);
  // order: between rows of a section, and Alt+arrow
  assert.equal(resolveDrop(items, 10, 7, 0.1, off("order")), null);
  assert.equal(stepDrop(items, 10, -1, off("order")), null);
  assert.ok(resolveDrop(items, 10, 7, 0.1, off("nest", "sections")));
  // sections: Pinned and Settled headers
  assert.ok(resolveDrop(items, 9, 3, 0.5, base));
  assert.equal(resolveDrop(items, 9, 3, 0.5, off("sections")), null);
  assert.equal(resolveDrop(items, 9, 11, 0.5, off("sections")), null);
  // super: in, and back out to a section
  assert.ok(resolveDrop(items, 9, 0, 0.5, base));
  assert.equal(resolveDrop(items, 9, 0, 0.5, off("super")), null);
  assert.equal(resolveDrop(items, 1, 6, 0.5, off("super")), null);
  // projects
  assert.ok(resolveDrop(items, 13, 2, 0.1, base));
  assert.equal(resolveDrop(items, 13, 2, 0.1, off("projects")), null);
  assert.ok(resolveDrop(items, 13, 2, 0.1, off("nest", "children", "unnest", "order", "sections", "super")));
});

test("with Reorder off, a sorted Active says nothing instead of explaining the sort", () => {
  const sorted = { ...base, manual: false, sortName: "Recent" };
  assert.equal(resolveDrop(items, 10, 7, 0.1, sorted)?.note, "Sorted by Recent");
  assert.equal(resolveDrop(items, 10, 7, 0.1, { ...sorted, off: new Set<DragKind>(["order"]) }), null);
});

test("every effect has its switch", () => {
  const known = context([thread("p")]);
  const kinds = [
    kindOf({ do: "projects", ids: [] }, { edge: "before" }, known),
    kindOf({ do: "super", ids: [] }, { edge: "on" }, known),
    kindOf({ do: "pin", id: "x", on: true }, { edge: "on" }, known),
    kindOf({ do: "pinOrder", id: "x", previous: null, next: null }, { edge: "before" }, known),
    kindOf({ do: "order", projectId: "a", ids: [] }, { edge: "before" }, known),
    kindOf({ do: "order", projectId: "p", ids: [] }, { edge: "before" }, known),
    kindOf({ do: "parent", id: "x", parent: "p" }, { edge: "on" }, known),
    kindOf({ do: "parent", id: "x", parent: "p" }, { edge: "after" }, known),
    kindOf({ do: "parent", id: "x", parent: null }, { edge: "on" }, known),
  ];
  assert.deepEqual(kinds, ["projects", "super", "sections", "order", "order", "children", "nest", "children", "unnest"]);
  assert.deepEqual(new Set(kinds), new Set(DRAG_KINDS));
});

test("with the pointer's place across the row, its right half nests and its left half places", () => {
  assert.equal(rowZone(0.5, 0.7), null);
  assert.equal(rowZone(0.2, 0.9), null);
  assert.equal(rowZone(0.1, 0.9), "before");
  assert.equal(rowZone(0.9, 0.9), "after");
  assert.equal(rowZone(0.45, 0.3), "before");
  assert.equal(rowZone(0.55, 0.3), "after");
  // On a drag: the left half of a sibling's middle reorders, its right half nests.
  assert.equal(resolveDrop(items, 9, 10, 0.5, base, 0.8)?.effects[0]?.do, "parent");
  assert.deepEqual(resolveDrop(items, 9, 10, 0.45, base, 0.2)?.edge, "before");
});

test("children keep pinned ones on top, and a folded parent's unlisted children keep their saved places", () => {
  const list: Item[] = [header("project", "a"), section("active"), row("p"), row("k1", 2), row("k2", 2), row("c1", 2), row("c2", 2)];
  const kid = (id: string, isPinned = false) => thread(id, { parentThreadId: "p", isPinned });
  const ctx = context([thread("p"), kid("k1", true), kid("k2", true), kid("c1"), kid("c2")]);
  assert.deepEqual(resolveDrop(list, 4, 3, 0.1, ctx)?.effects, [{ do: "order", projectId: "p", ids: ["k2", "k1", "c1", "c2"] }]);
  assert.deepEqual(resolveDrop(list, 6, 4, 0.9, ctx)?.effects, [{ do: "order", projectId: "p", ids: ["k1", "k2", "c2", "c1"] }]);
  const refused = resolveDrop(list, 6, 3, 0.1, ctx);
  assert.deepEqual(refused?.effects, []);
  assert.equal(refused?.note, "Pinned children stay on top");
  assert.deepEqual(resolveDrop(list, 3, 5, 0.9, ctx)?.effects, []);
  const some: Item[] = [header("project", "a"), section("active"), row("p"), row("k1", 2), row("k2", 2)];
  const saved = { ...ctx, order: { p: ["k1", "c2", "k2", "c1"] } };
  assert.deepEqual(resolveDrop(some, 4, 3, 0.1, saved)?.effects, [{ do: "order", projectId: "p", ids: ["k2", "c2", "k1", "c1"] }]);
});

test("a child dropped on the Pinned header is pinned and leaves its parent, as beside a row there", () => {
  const list: Item[] = [header("project", "a"), section("pinned"), section("active"), row("p"), row("c", 2)];
  const effects = resolveDrop(list, 4, 1, 0.5, context([thread("p"), thread("c", { parentThreadId: "p" })]))?.effects;
  assert.ok(effects?.some((effect) => effect.do === "pin" && effect.on));
  assert.ok(effects?.some((effect) => effect.do === "parent" && effect.parent === null));
});
