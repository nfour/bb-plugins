// What BB needs of the tab before it is opened: the nav badge, the header button and the
// figures they share with the dashboard. The dashboard itself is a chunk loaded later (app.tsx).
import { useEffect, useState } from "react";
import { experimental_Icon as Icon } from "@get-bb/plugin-sdk/app";
import { collector } from "./collector";
import { heapSlope, measures, mergeWindows, worstGap, type Line, type Measure, type NavLine, type StartLine, type WindowLine } from "./model";

export const RANGES = [
  { id: "15m", label: "15 minutes", ms: 15 * 60_000 },
  { id: "1h", label: "1 hour", ms: 60 * 60_000 },
] as const;

export function fmt(value: number | null, unit: Measure["unit"]): string {
  if (value == null) return "no data";
  const shown = Math.abs(value) >= 100 ? Math.round(value) : Math.round(value * 10) / 10;
  return `${shown} ${unit}`;
}

/** The figures the dashboard and the badge both read from a set of lines. */
export function compute(lines: Line[], heap: { t: number; mb: number }[], now: number, rangeMs: number) {
  const inRange = lines.filter((l) => l.t >= now - rangeMs);
  const windows = inRange.filter((l): l is WindowLine => l.kind === "window");
  const navs = inRange.filter((l): l is NavLine => l.kind === "nav");
  // Lines written before `quietMs` existed measured the end of the last long frame, not this: they are left out.
  const start = [...lines].reverse().find((l): l is StartLine => l.kind === "start" && l.quietMs != null);
  const merged = mergeWindows(windows);
  const rows = measures(
    merged,
    {
      // A switch still changing at the cap is a floor, not a measure.
      switches: navs.filter((n) => n.what === "thread-switch" && n.settled).map((n) => n.ms),
      panels: navs.filter((n) => n.what === "panel-open" && n.settled).map((n) => n.ms),
    },
    { settled: start && start.settled > 0 ? start.settled : null, capped: start?.capped },
    heapSlope(heap),
  );
  return { inRange, windows, merged, rows, navs, start };
}

/** The nav badge: the biggest gap as a multiple of its target, from what this page has already sent. */
export function useBadge() {
  const [, bump] = useState(0);
  useEffect(() => collector.onFlush(() => bump((n) => n + 1)), []);
  const live = collector.getLive();
  const { rows } = compute(collector.getHistory(), live.heap, Date.now(), RANGES[0].ms);
  const worst = worstGap(rows);
  if (!worst || worst.value == null) return null;
  const ratio = worst.value / worst.target;
  return {
    text: `${ratio >= 10 ? Math.round(ratio) : Math.round(ratio * 10) / 10}×`,
    tone: ratio > 2 ? ("critical" as const) : ("warning" as const),
    label: `${worst.label}: ${fmt(worst.value, worst.unit)}, target ${worst.target} ${worst.unit}`,
  };
}

/** Header actions: send what is gathered now instead of waiting for the minute. */
export function HeaderActions() {
  return (
    <button type="button" className="perf-sort perf-head-button" onClick={() => void collector.flushNow()} title="Send what is gathered so far to the server">
      <Icon name="ArrowReloadHorizontal" />
      Flush now
    </button>
  );
}
