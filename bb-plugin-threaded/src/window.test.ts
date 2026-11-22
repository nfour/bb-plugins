import assert from "node:assert/strict";
import { test } from "node:test";
import type { Item } from "./layout.ts";
import { gapNav, keptIndexes, rangeAt, segments } from "./window.ts";

const row = (id: string): Item => ({ kind: "row", key: id, id, depth: 1, foldKey: null, folded: false, urgent: null });
const project = (id: string): Item => ({ kind: "project", key: id, foldKey: id, projectId: id, title: id, color: null, count: 1, folded: false, foldedByDefault: false });
const section = (id: string): Item => ({ kind: "section", key: id, foldKey: id, section: "active", count: 1, folded: false, foldedByDefault: false });

test("the range covers the viewport and the overscan, inside the list", () => {
  assert.deepEqual(rangeAt(0, 300, 30, 100, 2), { from: 0, to: 12 });
  assert.deepEqual(rangeAt(600, 300, 30, 100, 2), { from: 18, to: 32 });
  assert.deepEqual(rangeAt(99999, 300, 30, 100, 2), { from: 100, to: 100 });
  assert.deepEqual(rangeAt(-40, 300, 30, 5, 2), { from: 0, to: 5 });
});

test("the first nine rows, the open thread and the stuck headers stay mounted", () => {
  const items: Item[] = [project("p"), section("s"), ...Array.from({ length: 30 }, (_, index) => row(`t${index}`))];
  const kept = keptIndexes(items, "t25", 20);
  assert.deepEqual(kept.sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 27]);
});

test("a later project replaces the stuck section", () => {
  const items: Item[] = [project("p"), section("s"), row("a"), project("q"), row("b"), row("c")];
  assert.ok(!keptIndexes(items, null, 5).includes(1));
  assert.ok(keptIndexes(items, null, 5).includes(3));
});

test("segments alternate items and gaps and cover the list", () => {
  assert.deepEqual(segments(10, 4, 6, [0, 8]), [
    { kind: "item", index: 0 }, { kind: "gap", from: 1, to: 4 }, { kind: "item", index: 4 }, { kind: "item", index: 5 },
    { kind: "gap", from: 6, to: 8 }, { kind: "item", index: 8 }, { kind: "gap", from: 9, to: 10 },
  ]);
  assert.deepEqual(segments(0, 0, 0, []), []);
});

test("a gap's navigation lists real rows only", () => {
  const items: Item[] = [project("p"), row("a"), { kind: "stub", key: "s", id: "b", depth: 1 }, row("c")];
  assert.equal(gapNav(items, 0, 4, () => "prj"), "a:prj c:prj");
});

test("a range left over from a longer list mounts nothing past the end", () => {
  assert.deepEqual(segments(2, 0, 40, []), [{ kind: "item", index: 0 }, { kind: "item", index: 1 }]);
  assert.deepEqual(segments(0, 0, 40, []), []);
  assert.deepEqual(segments(3, 10, 40, []), [{ kind: "gap", from: 0, to: 3 }]);
});
