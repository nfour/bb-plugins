import { strict as assert } from "node:assert";
import { test } from "node:test";
import { fillColour, fillsOf, geometry, MAX_BARS, nextReset, pickMachine, pickProvider, stopAt } from "./model.ts";
import type { UsageMachine, UsageWindow } from "./shared.ts";

const NOW = Date.parse("2026-11-25T00:00:00Z");
const at = (hours: number) => new Date(NOW + hours * 3_600_000).toISOString();

const win = (label: string, usedPercent: number, resetsAt: string | null = at(5)): UsageWindow => ({ label, usedPercent, resetsAt });

const machine = (id: string, extra: Partial<UsageMachine> = {}): UsageMachine => ({
  id,
  status: "connected",
  error: null,
  providers: [{ providerId: "claude-code", displayName: "Claude Code", windows: [win("Five-hour limit", 9)] }],
  ...extra,
});

test("the card's choice wins, then a source, then the thread's machine, then a connected one", () => {
  const a = machine("host_a");
  const b = machine("host_b");
  const off = machine("host_off", { status: "disconnected" });
  const source = machine("source:remote");
  assert.equal(pickMachine([a, b], "host_b", "host_a")?.id, "host_b");
  assert.equal(pickMachine([a, source], null, "host_a")?.id, "source:remote");
  assert.equal(pickMachine([off, a, b], null, "host_b")?.id, "host_b");
  assert.equal(pickMachine([off, a, b], "gone", null)?.id, "host_a");
  assert.equal(pickMachine([off], null, null)?.id, "host_off");
  assert.equal(pickMachine([], null, null), null);
});

test("a source with an error and no providers is skipped", () => {
  const broken = machine("source:x", { status: "disconnected", error: "nope", providers: [] });
  assert.equal(pickMachine([broken, machine("host_a")], null, null)?.id, "host_a");
});

test("the first provider with windows is drawn; none, signed out or disconnected draws the glyph", () => {
  const signedOut = { providerId: "codex", displayName: "Codex", windows: null };
  const empty = { providerId: "x", displayName: "X", windows: [] };
  const claude = machine("h").providers[0]!;
  assert.equal(pickProvider(machine("h", { providers: [signedOut, empty, claude] }))?.providerId, "claude-code");
  assert.equal(pickProvider(machine("h", { providers: [signedOut] })), null);
  assert.equal(pickProvider(machine("h", { status: "disconnected" })), null);
  assert.equal(pickProvider(null), null);
});

test("bars are clamped and empty once their reset has passed", () => {
  assert.deepEqual(
    fillsOf([win("5h", 9), win("Week", 75), win("Odd", 140), win("Neg", -3)], NOW),
    [9, 75, 100, 0],
  );
  assert.equal(fillsOf([win("5h", 60, at(-1))], NOW)[0], 0);
  assert.equal(fillsOf([win("5h", 60, null)], NOW)[0], 60);
  assert.equal(fillsOf([win("5h", Number.NaN)], NOW)[0], 0);
});

test("at most four bars", () => {
  const many = Array.from({ length: 6 }, (_, i) => win(`w${i}`, i * 10));
  assert.equal(fillsOf(many, NOW).length, MAX_BARS);
});

test("the gradient holds ink to 33, then amber 50, orange 66, red from 98", () => {
  assert.deepEqual(stopAt(0), { from: 0, t: 0 });
  assert.deepEqual(stopAt(33), { from: 0, t: 0 });
  assert.deepEqual(stopAt(50), { from: 1, t: 0 });
  assert.deepEqual(stopAt(66), { from: 2, t: 0 });
  assert.equal(fillColour(20), "var(--usage-bars-stop-0)");
  assert.equal(fillColour(41.5), "color-mix(in oklab, var(--usage-bars-stop-1) 50%, var(--usage-bars-stop-0))");
  assert.equal(fillColour(50), "var(--usage-bars-stop-1)");
  assert.equal(fillColour(58), "color-mix(in oklab, var(--usage-bars-stop-2) 50%, var(--usage-bars-stop-1))");
  assert.equal(fillColour(82), "color-mix(in oklab, var(--usage-bars-stop-3) 50%, var(--usage-bars-stop-2))");
  assert.equal(fillColour(98), "var(--usage-bars-stop-3)");
  assert.equal(fillColour(100), "var(--usage-bars-stop-3)");
});

test("the next reset is the earliest still ahead", () => {
  assert.equal(nextReset([win("a", 1, at(-1)), win("b", 1, at(30)), win("c", 1, at(2)), win("d", 1, null)], NOW), NOW + 2 * 3_600_000);
  assert.equal(nextReset([win("a", 1, at(-1))], NOW), null);
});

test("columns fill upward from the baseline, rows to the right, inside 3..21", () => {
  const cols = geometry("columns", [0, 50, 100]);
  assert.equal(cols.length, 3);
  assert.equal(cols[0]!.fill, null);
  for (const { track } of cols) {
    assert.ok(track.x >= 3 && track.x + track.w <= 21 + 1e-9);
    assert.equal(track.y, 3);
    assert.equal(track.h, 18);
  }
  assert.equal(cols[1]!.fill!.h, 9);
  assert.equal(cols[1]!.fill!.y + cols[1]!.fill!.h, 21);
  assert.equal(cols[2]!.fill!.h, 18);
  assert.ok(Math.abs(cols[2]!.track.x + cols[2]!.track.w - 21) < 1e-9);

  const rows = geometry("rows", [1, 50]);
  assert.equal(rows[0]!.fill!.x, 3);
  assert.equal(rows[0]!.fill!.w, 1.5, "a tiny share still shows");
  assert.equal(rows[1]!.fill!.w, 9);
  assert.equal(rows[1]!.track.w, 18);
  assert.deepEqual(geometry("rows", []), []);
});
