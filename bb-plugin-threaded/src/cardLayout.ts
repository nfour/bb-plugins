// What a hover card shows and in what order, read from its saved lists. Pure.
// A new action or row goes in the list here; the compiler then asks for its name and node in `Panel.tsx` and
// `Hover.tsx`. Saved lists need no migration: anything they do not name joins the end.
export const CARD_ACTIONS = ["float", "pin", "super", "settle", "rename", "split", "more"] as const;
export type CardAction = (typeof CARD_ACTIONS)[number];
export const CARD_ROWS = ["actions", "title", "times", "location", "messages", "composer", "ports", "children"] as const;
export type CardRow = (typeof CARD_ROWS)[number];

const itemsOf = <T extends string>(value: string, all: readonly T[]): T[] => [...new Set(value.split(",").map((item) => item.trim()))].filter((item): item is T => (all as readonly string[]).includes(item));

/** The saved order, without anything unknown; anything it does not name yet goes at the end. */
export function readCardOrder<T extends string>(value: string, all: readonly T[]): T[] {
  const saved = itemsOf(value, all);
  return [...saved, ...all.filter((item) => !saved.includes(item))];
}

export const readCardOff = <T extends string>(value: string, all: readonly T[]): ReadonlySet<T> => new Set(itemsOf(value, all));

export function moveCardItem<T>(order: readonly T[], index: number, by: -1 | 1): T[] {
  const target = index + by;
  if (index < 0 || index >= order.length || target < 0 || target >= order.length) return [...order];
  const next = [...order];
  [next[index], next[target]] = [next[target]!, next[index]!];
  return next;
}

export function withCardOff<T extends string>(off: ReadonlySet<T>, item: T, isOff: boolean): string {
  const next = new Set(off);
  if (isOff) next.add(item);
  else next.delete(item);
  return [...next].join(",");
}
