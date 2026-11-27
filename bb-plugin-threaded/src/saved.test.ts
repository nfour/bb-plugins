import assert from "node:assert/strict";
import { test } from "node:test";
import { readFiled, readFolderList, expandParent, mergeFold, readFolds, readProjects, readSettled, applyChange, mergeSettled, readSectionConfig, readPins } from "./saved.ts";
import { EMPTY_STATE, MAX_FOLDS, MAX_SETTLED, NUMBER_KEYS, SETTINGS, isFoldKey, readNumber } from "./shared.ts";

test("fold keys", () => {
  for (const key of ["p:prj_1", "s:prj_1:settled", "t:thr_a-b"]) assert.equal(isFoldKey(key), true, key);
  for (const key of ["", "x:1", "p:", "s:a:B", "p:a b", 3, null]) assert.equal(isFoldKey(key), false, String(key));
});

test("saved values are read defensively", () => {
  assert.deepEqual(readFolds(["p:a", "p:a", "bad", 1]), ["p:a"]);
  assert.deepEqual(readFolds("nope"), []);
  assert.deepEqual(readSettled({ a: 1, b: "x", c: Number.NaN }), { a: 1 });
  assert.deepEqual(readSettled([1]), {});
  assert.deepEqual(readProjects({ order: ["a", 2], omitted: null }), { order: ["a"], omitted: [], sections: {}, colors: {}, folders: {} });
  assert.deepEqual(readProjects(null), { order: [], omitted: [], sections: {}, colors: {}, folders: {} });
});

test("mergeFold returns the same array when nothing changes, and past the cap drops the oldest", () => {
  const folds = ["p:a"];
  assert.equal(mergeFold(folds, "p:a", true), folds);
  assert.equal(mergeFold(folds, "p:b", false), folds);
  assert.deepEqual(mergeFold(folds, "p:b", true), ["p:a", "p:b"]);
  assert.deepEqual(mergeFold(folds, "p:a", false), []);
  const full = Array.from({ length: MAX_FOLDS }, (_, index) => `p:${index}`);
  const next = mergeFold(full, "p:more", true);
  assert.equal(next.length, MAX_FOLDS);
  assert.equal(next[0], "p:1");
  assert.equal(next.at(-1), "p:more");
});

test("numbers are held to their range", () => {
  for (const key of NUMBER_KEYS) {
    const { min, max, default: fallback } = SETTINGS[key];
    assert.equal(readNumber({ [key]: min - 100 }, key), min);
    assert.equal(readNumber({ [key]: max + 100 }, key), max);
    assert.equal(readNumber({ [key]: "x" }, key), fallback);
    assert.equal(readNumber(undefined, key), fallback);
  }
});

test("settling ends a Super Pin, and unsettling does not bring it back", () => {
  const state = { ...EMPTY_STATE, superPins: ["a", "b"] };
  const settled = applyChange(state, { kind: "settle", id: "a", at: 9 });
  assert.deepEqual(settled.superPins, ["b"]);
  assert.equal(settled.settled.a, 9);
  const back = applyChange(settled, { kind: "settle", id: "a", at: null });
  assert.deepEqual(back.superPins, ["b"]);
  assert.equal(back.settled.a, undefined);
});

test("a change that changes nothing keeps the object", () => {
  const state = { ...EMPTY_STATE, superPins: ["a"], settled: { b: 3 } };
  assert.equal(applyChange(state, { kind: "super", ids: ["a"] }), state);
  assert.equal(applyChange(state, { kind: "settle", id: "b", at: 3 }), state);
  assert.equal(applyChange(state, { kind: "settle", id: "c", at: null }), state);
  assert.equal(applyChange(state, { kind: "sections", projectId: "p", value: null }), state);
});

test("a saved section config is completed, and junk is refused", () => {
  assert.deepEqual(readSectionConfig({ order: ["settled", "working", "nope"], off: ["working", "active", 3], folded: "x" }), { order: ["settled", "pinned", "active"], off: ["active"], folded: [] });
  assert.equal(readSectionConfig("x"), null);
  assert.equal(readSectionConfig({ off: [] }), null);
});

test("the settled map keeps the newest past its limit", () => {
  const full = Object.fromEntries(Array.from({ length: MAX_SETTLED }, (_, index) => [`t${index}`, index + 1]));
  const next = mergeSettled(full, "new", 999999);
  assert.equal(Object.keys(next).length, MAX_SETTLED);
  assert.equal(next.new, 999999);
  assert.equal(next.t0, undefined);
});

test("project colours are read defensively", () => {
  const colors = { a: "#e0559a", b: "red", "": "#000000", c: 4 };
  assert.deepEqual(readProjects({ colors }).colors, { a: "#e0559a" });
});

test("saved kept cards are valid, one per key and bounded", () => {
  assert.deepEqual(readPins("nope"), []);
  assert.deepEqual(
    readPins([{ key: "thr_a", x: 10, y: 20 }, { key: "thr_a", x: 1, y: 1 }, { key: "project:p_b", x: -5, y: 0 }, { key: "bad key", x: 1, y: 1 }, { key: "thr_c", x: 1.5, y: 1 }]),
    [{ key: "thr_a", x: 10, y: 20 }, { key: "project:p_b", x: -5, y: 0 }],
  );
  assert.equal(readPins(Array.from({ length: 40 }, (_, index) => ({ key: `t${index}`, x: 0, y: 0 }))).length, 12);
});

test("kept cards change only when they differ", () => {
  const pins = [{ key: "a", x: 1, y: 2 }];
  const state = { ...EMPTY_STATE, pins };
  assert.equal(applyChange(state, { kind: "pins", pins: [{ key: "a", x: 1, y: 2 }] }), state);
  assert.deepEqual(applyChange(state, { kind: "pins", pins: [{ key: "a", x: 3, y: 2 }] }).pins, [{ key: "a", x: 3, y: 2 }]);
});

test("a new child opens its folded parent once", () => {
  const folds = ["p:x"];
  const opened = expandParent(folds, "thr_a");
  assert.deepEqual(opened, ["p:x", "t:thr_a"]);
  assert.equal(expandParent(opened, "thr_a"), opened);
});

test("folders are read defensively, and deleting one sends its threads back to Active", () => {
  const good = { id: "fabcd" as const, name: "Later", icon: "star", titled: false };
  assert.deepEqual(readFolderList([good, good, { ...good, id: "Fbad" }, { ...good, id: "fxyzw", name: " " }, { ...good, id: "fqrst", icon: "nope" }]), [good]);
  assert.deepEqual(readFiled({ t1: "fabcd", t2: "active", "bad id": "fabcd" }), { t1: "fabcd" });
  const two = { id: "fefgh" as const, name: "Bugs", icon: "bug", titled: true };
  let state = applyChange(EMPTY_STATE, { kind: "folders", projectId: "p", folders: [good, two] });
  state = applyChange(state, { kind: "file", id: "t1", folder: "fabcd" });
  state = applyChange(state, { kind: "file", id: "t2", folder: "fefgh" });
  assert.deepEqual(state.filed, { t1: "fabcd", t2: "fefgh" });
  state = applyChange(state, { kind: "folders", projectId: "p", folders: [two] });
  assert.deepEqual(state.filed, { t2: "fefgh" });
  assert.deepEqual(state.projects.folders, { p: [two] });
  assert.deepEqual(applyChange(state, { kind: "file", id: "t2", folder: null }).filed, {});
});
