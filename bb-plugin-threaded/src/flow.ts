// Where items sit once long sections and long child lists are capped. A capped run scrolls inside its own box, so the
// list around it sees one piece of the cap's height. A section's box can hold child boxes. Pure.
import type { Item } from "./layout.ts";
import { OVERSCAN } from "./window.ts";

/** `inner` holds the child runs capped inside a section's box, in the same indexes as the list. */
export type Cap = { from: number; to: number; height: number; inner?: readonly Cap[] };
export type Flow = { caps: readonly Cap[]; itemHeight: number; count: number };
export type FlowSegment = { kind: "item"; index: number } | { kind: "gap"; from: number; to: number } | { kind: "cap"; cap: Cap };

const isHeader = (item: Item) => item.kind === "divider" || item.kind === "section" || item.kind === "project" || item.kind === "super" || item.kind === "needs";
const isTop = (item: Item) => item.kind === "divider" || item.kind === "project" || item.kind === "super" || item.kind === "needs";

/** Whole rows only, and never fewer than three, so a capped run always reads as a list. */
export function capHeightFor(viewPercent: number, pixels: number, screen: number, itemHeight: number) {
  const wanted = viewPercent > 0 ? (screen * viewPercent) / 100 : pixels;
  return wanted > 0 ? Math.max(3, Math.floor(wanted / itemHeight)) * itemHeight : 0;
}

/**
 * Child lists taller than the cap, deepest first: a parent gets a box only if its own rows are too many once the
 * lists under it have theirs, so one long list of grandchildren never makes its parents scroll too.
 */
function childCaps(items: readonly Item[], from: number, to: number, itemHeight: number, childHeight: number) {
  const caps: Cap[] = [];
  if (childHeight <= 0) return caps;
  for (let index = from; index < to; ) {
    const item = items[index]!;
    if (item.kind !== "row" && item.kind !== "stub") {
      index += 1;
      continue;
    }
    const run = foldRun(items, index);
    if (run.to > run.from) {
      const inner = childCaps(items, run.from, run.to, itemHeight, childHeight);
      if (ownHeight(run.to - run.from, inner, itemHeight) > childHeight) {
        caps.push({ from: run.from, to: run.to, height: childHeight, ...(inner.length ? { inner } : null) });
      } else caps.push(...inner);
    }
    index = run.to;
  }
  return caps;
}

/** The height of a run's rows that are not already inside a box of their own. */
const ownHeight = (rows: number, boxes: readonly Cap[], itemHeight: number) => (rows - boxes.reduce((sum, cap) => sum + cap.to - cap.from, 0)) * itemHeight;

/**
 * `lead` names what the rows before the first header are. The sidebar always opens with a header. A card's list does not:
 * a project card opens with its headerless sections ("section"), and a thread card with the thread's children ("children").
 */
export function makeFlow(items: readonly Item[], itemHeight: number, sectionHeight: number, childHeight = 0, lead?: "section" | "children"): Flow {
  const caps: Cap[] = [];
  let start = 0;
  if (lead && (sectionHeight > 0 || childHeight > 0)) {
    while (start < items.length && !isHeader(items[start]!)) start += 1;
    const inner = childCaps(items, 0, start, itemHeight, childHeight);
    const height = lead === "children" ? childHeight : sectionHeight;
    if (height > 0 && ownHeight(start, inner, itemHeight) > height) caps.push({ from: 0, to: start, height, ...(inner.length ? { inner } : null) });
    else caps.push(...inner);
  }
  if (sectionHeight > 0 || childHeight > 0) {
    for (let index = start; index < items.length; index += 1) {
      if (!isHeader(items[index]!)) continue;
      let end = index + 1;
      while (end < items.length && !isHeader(items[end]!)) end += 1;
      const rows = end - index - 1;
      let inner = childCaps(items, index + 1, end, itemHeight, childHeight);
      const first = items[index + 1];
      const headerless = items[index]!.kind === "project" && (first?.kind === "row" || first?.kind === "stub") && first.bare !== undefined;
      const inSection = (items[index]!.kind === "section" || headerless) && sectionHeight > 0;
      // A child box as tall as the section's would leave two scrollbars over the same rows: keep its parent in view.
      if (inSection && inner.length && ownHeight(rows, inner, itemHeight) > sectionHeight) {
        const roomy = Math.max(3 * itemHeight, sectionHeight - 2 * itemHeight);
        if (roomy < childHeight) inner = childCaps(items, index + 1, end, itemHeight, roomy);
      }
      if (inSection && ownHeight(rows, inner, itemHeight) > sectionHeight) {
        caps.push({ from: index + 1, to: end, height: sectionHeight, ...(inner.length ? { inner } : null) });
      } else caps.push(...inner);
      index = end - 1;
    }
  }
  return { caps, itemHeight, count: items.length };
}

/** A box's own flow, indexed from its first row. */
export function subFlow(cap: Cap, itemHeight: number): Flow {
  return { caps: (cap.inner ?? []).map((inner) => ({ ...inner, from: inner.from - cap.from, to: inner.to - cap.from })), itemHeight, count: cap.to - cap.from };
}

export const capAt = (flow: Flow, index: number) => flow.caps.find((cap) => index >= cap.from && index < cap.to);

/** The boxes holding an item, outermost first. */
export function capChain(flow: Flow, index: number) {
  const chain: Cap[] = [];
  let caps = flow.caps;
  for (;;) {
    const cap = caps.find((candidate) => index >= candidate.from && index < candidate.to);
    if (!cap) return chain;
    chain.push(cap);
    caps = cap.inner ?? [];
  }
}

/**
 * The working rows that stay at the top of a box, each with its offset, stacked in list order. Rows in a child box
 * stay in that box. One row of the box is always left to scroll.
 */
export function stuckRows(items: readonly Item[], cap: Cap, working: (id: string) => boolean, itemHeight: number) {
  const stuck = new Map<number, number>();
  const most = Math.max(1, Math.floor(cap.height / itemHeight) - 1);
  for (let index = cap.from; index < cap.to && stuck.size < most; index += 1) {
    const inner = cap.inner?.find((candidate) => index >= candidate.from && index < candidate.to);
    if (inner) {
      index = inner.to - 1;
      continue;
    }
    const item = items[index]!;
    if (item.kind === "row" && working(item.id)) stuck.set(index, stuck.size * itemHeight);
  }
  return stuck;
}

/** The position of an item in this flow; anything inside a box is at the box's top. */
export function topOf(flow: Flow, index: number) {
  let saved = 0;
  let at = index;
  for (const cap of flow.caps) {
    if (cap.to <= index) saved += (cap.to - cap.from) * flow.itemHeight - cap.height;
    else if (cap.from <= index) at = cap.from;
  }
  return at * flow.itemHeight - saved;
}

export function indexAt(flow: Flow, top: number) {
  let index = 0;
  let position = 0;
  for (const cap of flow.caps) {
    const start = position + (cap.from - index) * flow.itemHeight;
    if (top < start) break;
    if (top < start + cap.height) return cap.from;
    position = start + cap.height;
    index = cap.to;
  }
  return Math.min(Math.max(0, flow.count - 1), index + Math.floor(Math.max(0, top - position) / flow.itemHeight));
}

/** The mounted range. A box in view counts whole: it windows its own rows. */
export function flowRange(flow: Flow, scrollTop: number, viewport: number, overscan = OVERSCAN) {
  const top = Math.max(0, scrollTop);
  let from = Math.max(0, indexAt(flow, top) - overscan);
  let to = Math.min(flow.count, indexAt(flow, top + viewport) + 1 + overscan);
  from = capAt(flow, from)?.from ?? from;
  if (to > 0) to = capAt(flow, to - 1)?.to ?? to;
  return { from, to };
}

export function flowSegments(flow: Flow, from: number, to: number, kept: readonly number[]): FlowSegment[] {
  const mounted = new Set(kept.filter((index) => index >= 0 && index < flow.count));
  for (let index = from; index < Math.min(to, flow.count); index += 1) mounted.add(index);
  const out: FlowSegment[] = [];
  let next = 0;
  for (const index of [...mounted].sort((a, b) => a - b)) {
    if (index < next) continue;
    const cap = capAt(flow, index);
    const start = cap?.from ?? index;
    if (start > next) out.push({ kind: "gap", from: next, to: start });
    out.push(cap ? { kind: "cap", cap } : { kind: "item", index });
    next = cap?.to ?? index + 1;
  }
  if (next < flow.count) out.push({ kind: "gap", from: next, to: flow.count });
  return out;
}

/** The items that disappear when the item at `index` folds. */
export function foldRun(items: readonly Item[], index: number): { from: number; to: number } {
  const item = items[index];
  let to = index + 1;
  if (!item) return { from: to, to };
  if (item.kind === "row" || item.kind === "stub") {
    while (to < items.length) {
      const next = items[to]!;
      if ((next.kind !== "row" && next.kind !== "stub") || next.depth <= item.depth) break;
      to += 1;
    }
  } else if (item.kind === "section") {
    while (to < items.length && !isHeader(items[to]!)) to += 1;
  } else {
    while (to < items.length && !isTop(items[to]!)) to += 1;
  }
  return { from: index + 1, to };
}
