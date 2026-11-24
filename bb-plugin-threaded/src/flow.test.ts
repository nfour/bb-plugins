import assert from "node:assert/strict";
import { test } from "node:test";
import { capAt, capChain, capHeightFor, flowRange, flowSegments, foldRun, indexAt, makeFlow, stuckRows, subFlow, topOf } from "./flow.ts";
import type { Item } from "./layout.ts";

const project = (id: string) => ({ kind: "project", key: `p:${id}`, foldKey: id, projectId: id, title: id, color: null, count: 0, folded: false, foldedByDefault: false }) as unknown as Item;
const section = (id: string) => ({ kind: "section", key: `s:${id}`, foldKey: id, section: "active", count: 0, folded: false, foldedByDefault: false }) as unknown as Item;
const row = (id: string, depth = 1) => ({ kind: "row", key: `r:${id}`, id, depth, foldKey: null, folded: false }) as unknown as Item;
const rows = (count: number) => Array.from({ length: count }, (_, index) => row(`t${index}`));

// 0 project, 1 section, 2–21 rows, 22 section, 23–24 rows
const list = [project("a"), section("x"), ...rows(20), section("y"), row("u"), row("v")];

test("only a section taller than the cap is capped", () => {
  const flow = makeFlow(list, 10, 100);
  assert.deepEqual(flow.caps, [{ from: 2, to: 22, height: 100 }]);
  assert.deepEqual(makeFlow(list, 10, 0).caps, []);
  assert.deepEqual(makeFlow(list, 10, 200).caps, []);
});

test("a card list's rows before its first header are capped as children, or as a section", () => {
  const card = [...rows(6), section("y"), row("u")];
  assert.deepEqual(makeFlow(card, 10, 0, 40, "children").caps, [{ from: 0, to: 6, height: 40 }]);
  assert.deepEqual(makeFlow(card, 10, 40, 0, "section").caps, [{ from: 0, to: 6, height: 40 }]);
  assert.deepEqual(makeFlow(card, 10, 0, 40).caps, []);
  assert.deepEqual(makeFlow(card, 10, 0, 80, "children").caps, []);
});

test("the cap is whole rows and at least three", () => {
  assert.equal(capHeightFor(30, 0, 900, 25), 250);
  assert.equal(capHeightFor(0, 320, 900, 25), 300);
  assert.equal(capHeightFor(10, 0, 200, 25), 75);
  assert.equal(capHeightFor(0, 0, 900, 25), 0);
});

test("positions count a capped section at the cap's height", () => {
  const flow = makeFlow(list, 10, 100);
  assert.equal(topOf(flow, 2), 20);
  assert.equal(topOf(flow, 15), 20);
  assert.equal(topOf(flow, 22), 120);
  assert.equal(topOf(flow, 25), 150);
  assert.equal(indexAt(flow, 5), 0);
  assert.equal(indexAt(flow, 50), 2);
  assert.equal(indexAt(flow, 125), 22);
  assert.equal(indexAt(flow, 9999), 24);
});

test("a cap in view is mounted whole, as one piece", () => {
  const flow = makeFlow(list, 10, 100);
  const range = flowRange(flow, 30, 20, 0);
  assert.deepEqual(range, { from: 2, to: 22 });
  assert.deepEqual(flowSegments(flow, range.from, range.to, []), [
    { kind: "gap", from: 0, to: 2 },
    { kind: "cap", cap: { from: 2, to: 22, height: 100 } },
    { kind: "gap", from: 22, to: 25 },
  ]);
});

test("a kept row inside a cap mounts that cap", () => {
  const flow = makeFlow(list, 10, 100);
  assert.deepEqual(flowSegments(flow, 22, 25, [9]).map((part) => part.kind), ["gap", "cap", "item", "item", "item"]);
  assert.equal(capAt(flow, 9)?.from, 2);
  assert.equal(capAt(flow, 22), undefined);
});

test("with no caps the flow is plain arithmetic", () => {
  const flow = makeFlow(list, 10, 0);
  assert.equal(topOf(flow, 7), 70);
  assert.equal(indexAt(flow, 73), 7);
  assert.deepEqual(flowRange(flow, 70, 30, 1), { from: 6, to: 12 });
});

test("a fold covers what is under it and stops at the next peer", () => {
  assert.deepEqual(foldRun(list, 0), { from: 1, to: 25 });
  assert.deepEqual(foldRun(list, 1), { from: 2, to: 22 });
  const nested = [row("p", 1), row("c", 2), row("g", 3), row("d", 2), row("q", 1)];
  assert.deepEqual(foldRun(nested, 0), { from: 1, to: 4 });
  assert.deepEqual(foldRun(nested, 1), { from: 2, to: 3 });
  assert.deepEqual(foldRun(nested, 4), { from: 5, to: 5 });
});

// 0 project, 1 section, 2 parent, 3–12 its children, 13 a lone row
const family = [project("a"), section("x"), row("p", 1), ...Array.from({ length: 10 }, (_, index) => row(`c${index}`, 2)), row("q", 1)];

test("a long child list gets its own box, at its own height", () => {
  const flow = makeFlow(family, 10, 0, 50);
  assert.deepEqual(flow.caps, [{ from: 3, to: 13, height: 50 }]);
  assert.equal(topOf(flow, 13), 80);
  assert.deepEqual(makeFlow(family, 10, 0, 100).caps, []);
});

test("a section that fits once its child list is capped is not capped too", () => {
  const flow = makeFlow(family, 10, 70, 50);
  assert.deepEqual(flow.caps, [{ from: 3, to: 13, height: 50 }]);
});

// The family, then six more rows of its own: 2 parent, 3–12 children, 13–18 lone rows
const crowd = [...family, ...Array.from({ length: 5 }, (_, index) => row(`l${index}`, 1))];

test("a section with too many rows of its own holds the child box inside its box", () => {
  const flow = makeFlow(crowd, 10, 40, 30);
  assert.deepEqual(flow.caps, [{ from: 2, to: 19, height: 40, inner: [{ from: 3, to: 13, height: 30 }] }]);
  assert.deepEqual(capChain(flow, 7).map((cap) => cap.from), [2, 3]);
  assert.deepEqual(capChain(flow, 13).map((cap) => cap.from), [2]);
  assert.deepEqual(capChain(flow, 1), []);
  const inside = subFlow(flow.caps[0]!, 10);
  assert.deepEqual(inside.caps, [{ from: 1, to: 11, height: 30 }]);
  assert.equal(inside.count, 17);
  assert.equal(topOf(inside, 11), 40);
});

test("a child box shrinks rather than fill the section's box", () => {
  assert.deepEqual(makeFlow(crowd, 10, 50, 50).caps, [{ from: 2, to: 19, height: 50, inner: [{ from: 3, to: 13, height: 30 }] }]);
});

test("only the long list of grandchildren scrolls, not the parents above it", () => {
  const bots = [section("x"), row("bots", 1), row("news", 2), row("ai", 2), ...Array.from({ length: 27 }, (_, index) => row(`scan${index}`, 3))];
  assert.deepEqual(makeFlow(bots, 10, 70, 70).caps, [{ from: 4, to: 31, height: 70 }]);
});

test("a parent with too many rows of its own still scrolls, around its child's box", () => {
  const wide = [section("x"), row("p", 1), row("a", 2), ...Array.from({ length: 8 }, (_, index) => row(`g${index}`, 3)), ...Array.from({ length: 6 }, (_, index) => row(`b${index}`, 2))];
  assert.deepEqual(makeFlow(wide, 10, 0, 50).caps, [{ from: 2, to: 17, height: 50, inner: [{ from: 3, to: 11, height: 50 }] }]);
});

test("a list that fits under a parent that does not is left to the parent", () => {
  const deep = [section("x"), row("p", 1), row("m", 2), ...Array.from({ length: 6 }, (_, index) => row(`g${index}`, 3)), row("q", 1)];
  assert.deepEqual(makeFlow(deep, 10, 0, 65).caps, [{ from: 2, to: 9, height: 65 }]);
  assert.deepEqual(makeFlow(deep, 10, 0, 55).caps, [{ from: 3, to: 9, height: 55 }]);
});

test("working rows stack at the top of their own box", () => {
  const flow = makeFlow(list, 10, 100);
  const stuck = stuckRows(list, flow.caps[0]!, (id) => id === "t3" || id === "t9", 10);
  assert.deepEqual([...stuck], [[5, 0], [11, 10]]);
});

test("a row in a child box is left to that box, and one row always scrolls", () => {
  const flow = makeFlow(crowd, 10, 40, 30);
  const outer = flow.caps[0]!;
  assert.deepEqual([...stuckRows(crowd, outer, (id) => id === "c4", 10)], []);
  assert.deepEqual([...stuckRows(crowd, outer.inner![0]!, (id) => id === "c4", 10)], [[7, 0]]);
  assert.equal(stuckRows(crowd, outer, () => true, 10).size, 3);
});
