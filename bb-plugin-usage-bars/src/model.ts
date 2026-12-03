// The pure rules: which machine and provider the bars show, each bar's fill and colour, and where each bar sits in
// the icon's 24-unit box. No DOM, no SDK; tested in model.test.ts.
import type { Layout, UsageMachine, UsageProvider, UsageWindow } from "./shared.ts";

/**
 * The machine the built-in card would show, by its own rule: the one picked in the card, else a `source:` entry that
 * has something, else the current thread's machine, else a connected one, else the first.
 */
export function pickMachine(machines: readonly UsageMachine[], chosenId: string | null, threadHostId: string | null): UsageMachine | null {
  return (
    machines.find((m) => m.id === chosenId) ??
    machines.find((m) => m.id.startsWith("source:") && (m.error === null || m.providers.length > 0)) ??
    machines.find((m) => m.id === threadHostId) ??
    machines.find((m) => m.status === "connected") ??
    machines[0] ??
    null
  );
}

/** The first provider on the machine (in BB's provider order) with windows to draw; null draws BB's plain glyph. */
export function pickProvider(machine: UsageMachine | null): UsageProvider | null {
  if (!machine || machine.status === "disconnected") return null;
  return machine.providers.find((p) => p.windows !== null && p.windows.length > 0) ?? null;
}

/**
 * The fill's colour stops, by percent used: the theme's ink (white in dark) up to 33, amber at 50, orange at 66, red
 * from 98. The colours themselves are CSS custom properties in styles.css, `--usage-bars-stop-<index>`.
 */
export const STOPS = [33, 50, 66, 98] as const;

/** Where a fill sits on the gradient: between stop `from` and the next, `t` (0..1) of the way. */
export function stopAt(percent: number): { from: number; t: number } {
  const p = Math.min(100, Math.max(0, percent));
  for (let i = STOPS.length - 2; i >= 0; i--) {
    if (p >= STOPS[i]!) return { from: i, t: Math.min(1, (p - STOPS[i]!) / (STOPS[i + 1]! - STOPS[i]!)) };
  }
  return { from: 0, t: 0 };
}

/** The fill colour as CSS: a mix of two neighbouring stops. */
export function fillColour(percent: number): string {
  const { from, t } = stopAt(percent);
  const share = Math.round(t * 1000) / 10;
  if (share <= 0) return `var(--usage-bars-stop-${from})`;
  if (share >= 100) return `var(--usage-bars-stop-${from + 1})`;
  return `color-mix(in oklab, var(--usage-bars-stop-${from + 1}) ${share}%, var(--usage-bars-stop-${from}))`;
}

/** The most bars the icon holds; more windows than this keep BB's order and drop the rest. */
export const MAX_BARS = 4;

/** One fill per window, in the provider's order. */
export function fillsOf(windows: readonly UsageWindow[], now: number): number[] {
  return windows.slice(0, MAX_BARS).map((w) => {
    const reset = w.resetsAt === null ? NaN : Date.parse(w.resetsAt);
    const raw = Number.isFinite(w.usedPercent) ? w.usedPercent : 0;
    const percent = reset <= now ? 0 : Math.min(100, Math.max(0, raw));
    return percent;
  });
}

/** The earliest reset still ahead, in ms, or null: when it passes, a bar drops to empty and usage is read again. */
export function nextReset(windows: readonly UsageWindow[], now: number): number | null {
  let next: number | null = null;
  for (const w of windows.slice(0, MAX_BARS)) {
    const at = w.resetsAt === null ? NaN : Date.parse(w.resetsAt);
    if (at > now && (next === null || at < next)) next = at;
  }
  return next;
}

/** A rectangle in the icon's 24 × 24 box. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The area the bars share: BB's chart glyph spans 3..21 on both axes. */
const LO = 3;
const SPAN = 18;
/** The least a non-empty bar shows, so 1% still shows. */
const MIN_FILL = 1.5;

/** One bar as drawn: its track (the whole bar), its fill (null when empty) and the fill's colour. */
export interface Shape {
  track: Rect;
  fill: Rect | null;
  colour: string;
}

/** Each bar's shape, one per fill, laid out as `layout`. */
export function geometry(layout: Layout, percents: readonly number[]): Shape[] {
  const count = percents.length;
  if (count < 1) return [];
  const gap = count <= 2 ? 3 : 2;
  const thick = (SPAN - gap * (count - 1)) / count;
  return Array.from({ length: count }, (_, i) => {
    const across = LO + i * (thick + gap);
    const pct = percents[i]!;
    const colour = fillColour(pct);
    const length = pct <= 0 ? 0 : Math.max(MIN_FILL, (SPAN * Math.min(100, pct)) / 100);
    if (layout === "rows") {
      return { track: { x: LO, y: across, w: SPAN, h: thick }, fill: length === 0 ? null : { x: LO, y: across, w: length, h: thick }, colour };
    }
    return {
      track: { x: across, y: LO, w: thick, h: SPAN },
      fill: length === 0 ? null : { x: across, y: LO + SPAN - length, w: thick, h: length },
      colour,
    };
  });
}

