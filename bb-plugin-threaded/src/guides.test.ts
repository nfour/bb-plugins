import assert from "node:assert/strict";
import { test } from "node:test";
import { createGuidePaint, derivePaint, guideBackground, livePaths, onPath, QUIET } from "./guides.ts";
import { markGuides, type Item } from "./layout.ts";

const row = (id: string, depth: number, folded = false) => ({ kind: "row", key: `r:${id}`, id, depth, foldKey: null, folded, urgent: null }) as Item;
const stub = (id: string, depth: number) => ({ kind: "stub", key: `stub:${id}`, id, depth }) as Item;
const header = { kind: "section", key: "s", foldKey: "s", section: "active", count: 1, folded: false, foldedByDefault: false } as Item;

function paint(items: Item[], working: string[], parents: Record<string, string> = {}) {
  markGuides(items);
  const ids = items.flatMap((item) => ("id" in item ? [item.id] : []));
  const threads = [...new Set([...ids, ...Object.keys(parents)])].map((id) => ({ id, parentThreadId: parents[id] ?? null }));
  const isWorking = (id: string) => working.includes(id);
  const result = derivePaint(items, isWorking, livePaths(threads, isWorking));
  return (key: string) => result.get(key) ?? QUIET;
}

test("the path runs from a working thread through every ancestor's line", () => {
  const at = paint([row("p", 1), row("a", 2), row("a1", 3), row("b", 2)], ["a1"]);
  assert.equal(at("r:a1"), "101:");
  assert.equal(at("r:a"), "101:^");
  assert.equal(at("r:b"), QUIET);
});

test("a trunk stops at its lowest working child and passes idle siblings with quiet elbows", () => {
  const at = paint([row("p", 1), row("a", 2), row("b", 2), row("c", 2), row("d", 2)], ["a", "c"]);
  assert.equal(at("r:a"), "111:");
  assert.equal(at("r:b"), "110:");
  assert.equal(at("r:c"), "101:");
  assert.equal(at("r:d"), QUIET);
});

test("a line passing a nested row is lit on that row's rail", () => {
  const at = paint([row("p", 1), row("a", 2), row("a1", 3), row("b", 2)], ["b"]);
  assert.equal(at("r:a"), "110:");
  assert.equal(at("r:a1"), "000:2");
  assert.equal(at("r:b"), "101:");
});

test("the last child ends the line at its own elbow", () => {
  const at = paint([row("p", 1), row("a", 2), row("b", 2)], ["b"]);
  assert.equal(at("r:b"), "101:");
  assert.ok(!guideBackground(2, "", false, at("r:b")).includes("calc(var(--threaded-mid) + 1px) / 1px"));
});

test("a folded parent with work under it lights its own line up to its parent", () => {
  const at = paint([row("p", 1), row("a", 2, true), row("b", 2)], ["under-a"], { "under-a": "a", a: "p", b: "p" });
  assert.equal(at("r:a"), "101:");
  assert.equal(at("r:b"), QUIET);
});

test("a folded parent with nothing working under it stays quiet", () => {
  const at = paint([row("p", 1), row("a", 2, true)], [], { child: "a" });
  assert.equal(at("r:a"), QUIET);
});

test("a stub under a Super Pin carries the path of its working thread", () => {
  const at = paint([row("super", 1), stub("kid", 2), row("idle", 2)], ["kid"]);
  assert.equal(at("stub:kid"), "101:");
  assert.equal(at("r:idle"), QUIET);
});

test("a header ends every path", () => {
  const at = paint([row("a", 2), header, row("b", 2)], ["b"]);
  assert.equal(at("r:a"), QUIET);
  assert.equal(at("r:b"), "101:");
});

test("only rows whose lines changed are woken", () => {
  const store = createGuidePaint();
  const woken: string[] = [];
  for (const key of ["r:a", "r:b", "r:c"]) store.subscribe(key, () => woken.push(key));
  store.update(new Map([["r:a", "101:"]]));
  assert.deepEqual(woken, ["r:a"]);
  woken.length = 0;
  store.update(new Map([["r:a", "101:"], ["r:c", "110:"]]));
  assert.deepEqual(woken, ["r:c"]);
  woken.length = 0;
  store.update(new Map([["r:c", "110:"]]));
  assert.deepEqual(woken, ["r:a"]);
});

test("a cycle in parents cannot hang the walk", () => {
  const live = livePaths([{ id: "a", parentThreadId: "b" }, { id: "b", parentThreadId: "a" }], (id) => id === "a");
  assert.deepEqual([...live].sort(), ["a", "b"]);
});

test("a root thread's elbow lights when it or anything under it works", () => {
  const at = paint([row("idle", 1), row("p", 1), row("a", 2), row("solo", 1), row("f", 1, true)], ["a"], { deep: "f" });
  assert.equal(at("r:idle"), QUIET);
  assert.equal(at("r:p"), "001:^");
  assert.equal(at("r:solo"), QUIET);
  assert.equal(at("r:f"), QUIET);
  const folded = paint([row("f", 1, true)], ["deep"], { deep: "f" });
  assert.equal(folded("r:f"), "001:");
});

test("a root thread draws one elbow from the project's line and no rail", () => {
  const background = guideBackground(1, undefined, undefined, QUIET);
  assert.equal(background.split("no-repeat").length - 1, 1);
  assert.ok(background.includes(" 2px var(--threaded-mid)"));
});

test("a parent's elbow turns down into its children's line, lit only when a child is on the path", () => {
  const items = [row("p", 1), row("a", 2), row("b", 2)];
  const at = paint(items, ["b"]);
  const parent = items[0] as Extract<Item, { kind: "row" }>;
  assert.equal(parent.opens, true);
  assert.equal((items[2] as Extract<Item, { kind: "row" }>).opens, false);
  assert.equal(at("r:p"), "001:^");
  const lit = guideBackground(1, undefined, undefined, at("r:p"), true);
  assert.equal(lit.split("no-repeat").length - 1, 2);
  assert.ok(lit.split(", linear")[1]!.includes("guide-live"));
  const quiet = guideBackground(1, undefined, undefined, QUIET, true);
  assert.ok(!quiet.includes("guide-live"));
});

test("a working parent with idle children lights its elbow but not the drop", () => {
  const at = paint([row("p", 1), row("a", 2)], ["p"]);
  assert.equal(at("r:p"), "001:");
  const background = guideBackground(1, undefined, undefined, at("r:p"), true);
  assert.ok(background.split(", linear")[0]!.includes("guide-live"));
  assert.ok(!background.split(", linear")[1]!.includes("guide-live"));
});

test("a parent is on the path when a child works; a sibling the trunk only passes is not", () => {
  const at = paint([row("p", 1), row("a", 2), row("b", 2), row("c", 2)], ["c"]);
  assert.equal(onPath(at("r:p")), true);
  assert.equal(onPath(at("r:c")), true);
  assert.equal(onPath(at("r:a")), false);
  assert.equal(onPath(at("r:b")), false);
});
