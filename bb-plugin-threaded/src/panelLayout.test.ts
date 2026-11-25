import assert from "node:assert/strict";
import { test } from "node:test";
import { NEEDS, PANEL, STATE_WORDS, matchGroup, partOf, sliderTicks, type PanelGroup } from "./panelLayout.ts";
import { helpFor } from "./panelHelp.ts";
import { DEFAULT_SECTIONS, SETTINGS, withSection } from "./shared.ts";

const groups: readonly (PanelGroup & { tab: string })[] = PANEL.flatMap((page) => page.groups.map((group) => ({ ...group, tab: page.tab })));

test("every setting has exactly one place in the panel", () => {
  const placed = groups.flatMap((group) => [...group.keys]);
  assert.equal(new Set(placed).size, placed.length);
  assert.deepEqual([...placed].sort(), Object.keys(SETTINGS).sort());
});

test("the find box matches a group's name, or only the settings that fit", () => {
  const rows = groups.find((group) => group.id === "rows")!;
  assert.equal(matchGroup(rows, "Layout", ""), "all");
  assert.equal(matchGroup(rows, "Layout", "ROWS"), "all");
  const found = matchGroup(rows, "Layout", "indent");
  assert.ok(found !== "all" && found?.has("indent") && found.size === 1);
  assert.equal(matchGroup(rows, "Layout", "nothing like this"), null);
});

test("every word has to fit", () => {
  const timeline = groups.find((group) => group.id === "timeline")!;
  const found = matchGroup(timeline, "Hover Card", "message lines");
  assert.ok(found !== "all" && found?.has("hoverMessageLines"));
  assert.equal(matchGroup(timeline, "Hover Card", "message zebra"), null);
});

test("slider labels start and end on the range and never repeat", () => {
  assert.deepEqual(sliderTicks(10, 90).map((tick) => tick.value), [10, 30, 50, 70, 90]);
  assert.deepEqual(sliderTicks(1, 3).map((tick) => tick.value), [1, 2, 3]);
  assert.equal(sliderTicks(24, 48).at(-1)?.at, 1);
});

test("every switch names two different states", () => {
  const switches = Object.entries(SETTINGS).filter(([, setting]) => setting.type === "boolean").map(([key]) => key);
  assert.deepEqual(Object.keys(STATE_WORDS).sort(), switches.sort());
  for (const [on, off] of Object.values(STATE_WORDS)) assert.notEqual(on, off);
});

test("every setting with a (?) has a written note, and switches and choices explain each state", () => {
  for (const [key, setting] of Object.entries(SETTINGS)) {
    if (/(Slant|Size)$/.test(key)) continue;
    const note = helpFor(key as keyof typeof SETTINGS);
    assert.notEqual(note.lead, (setting as { hint?: string }).hint, `${key} has only its hint`);
    if (setting.type === "boolean") assert.equal(note.points?.length, 2, key);
    if (setting.type === "select" && !/Weight$/.test(key)) assert.equal(note.points?.length, setting.options.length, key);
  }
});

test("only Settled can start folded, and writing clears an old folded Pinned or Active", () => {
  const old = { ...DEFAULT_SECTIONS, folded: ["pinned", "settled"] as ("pinned" | "settled")[] };
  assert.deepEqual(withSection(old, "off", "active", true).folded, ["settled"]);
  assert.deepEqual(withSection(old, "off", "active", true).off, ["active"]);
  assert.deepEqual(withSection(DEFAULT_SECTIONS, "folded", "settled", false).folded, []);
});

test("every group has a Behavior or Layout box, and the page order keeps Behavior first", async () => {
  const { partsOf, partOf } = await import("./panelLayout.ts");
  for (const group of groups) assert.ok(partsOf(group).length > 0, group.id);
  assert.equal(partOf("autoCollapse"), "behavior");
  assert.equal(partOf("rowHeight"), "layout");
  // A switch that turns a feature on or off is Behavior, even where the rest of its page is Layout.
  for (const key of ["searchBox", "noticesBox", "hoverCard", "hoverComposer", "needsYou", "superPinsOn"] as const) assert.equal(partOf(key), "behavior", key);
  assert.equal(partOf("searchPlace"), "layout");
  const opening = groups.find((group) => group.id === "opening")!;
  assert.deepEqual(partsOf(opening), ["behavior", "layout"]);
});

test("every greyed Layout setting waits on Behavior switches", () => {
  for (const [key, needs] of Object.entries(NEEDS)) {
    assert.equal(partOf(key as never), "layout", key);
    for (const need of needs ?? []) {
      assert.equal(partOf(need), "behavior", need);
      assert.equal(SETTINGS[need].type, "boolean", need);
    }
  }
});
