import assert from "node:assert/strict";
import { test } from "node:test";
import { PANEL, matchGroup, type PanelGroup } from "./panelLayout.ts";
import { SETTINGS } from "./shared.ts";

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
