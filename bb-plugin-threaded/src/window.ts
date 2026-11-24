// Which items are mounted, for a list of equal rows. Capped sections have their own heights in `flow.ts`. Pure.
import type { Item } from "./layout.ts";

export const OVERSCAN = 12;
/** bb numbers ⌘1–⌘9 over the first nine mounted row anchors, so those stay mounted. */
export const JUMP_ROWS = 9;

export function rangeAt(scrollTop: number, viewport: number, itemHeight: number, count: number, overscan = OVERSCAN) {
  const first = Math.floor(Math.max(0, scrollTop) / itemHeight);
  const last = Math.ceil((Math.max(0, scrollTop) + viewport) / itemHeight);
  return { from: Math.max(0, Math.min(count, first - overscan)), to: Math.min(count, last + overscan) };
}

/** Items mounted outside the range: the jump-key rows, the open thread, and the headers that stick above `from`. */
export function keptIndexes(items: readonly Item[], activeId: string | null, from: number): number[] {
  const kept: number[] = [];
  let rows = 0;
  let header = -1;
  let section = -1;
  items.forEach((item, index) => {
    if (item.kind === "row") {
      if (rows < JUMP_ROWS || item.id === activeId) kept.push(index);
      rows += 1;
    }
    if (index >= from) return;
    if (item.kind === "project" || item.kind === "super") {
      header = index;
      section = -1;
    } else if (item.kind === "section") section = index;
  });
  if (header >= 0) kept.push(header);
  if (section >= 0) kept.push(section);
  return kept;
}

export type Segment = { kind: "item"; index: number } | { kind: "gap"; from: number; to: number };

export function segments(count: number, from: number, to: number, kept: readonly number[]): Segment[] {
  const mounted = new Set(kept.filter((index) => index >= 0 && index < count));
  // The range can be one render behind a list that just got shorter.
  for (let index = from; index < Math.min(to, count); index += 1) mounted.add(index);
  const sorted = [...mounted].sort((a, b) => a - b);
  const out: Segment[] = [];
  let next = 0;
  for (const index of sorted) {
    if (index > next) out.push({ kind: "gap", from: next, to: index });
    out.push({ kind: "item", index });
    next = index + 1;
  }
  if (next < count) out.push({ kind: "gap", from: next, to: count });
  return out;
}

/** What bb's next/previous-thread keys read from a gap: `threadId:projectId` pairs in list order, real rows only. */
export function gapNav(items: readonly Item[], from: number, to: number, projectOf: (id: string) => string | undefined): string {
  const pairs: string[] = [];
  for (let index = from; index < to; index += 1) {
    const item = items[index];
    if (item?.kind !== "row") continue;
    const projectId = projectOf(item.id);
    if (projectId) pairs.push(`${item.id}:${projectId}`);
  }
  return pairs.join(" ");
}
