// What the icon draws, held outside React: the overlay writes it after each read, every drawn icon reads it.
import { useSyncExternalStore } from "react";
import { geometry, type Shape } from "./model.ts";
import type { Layout } from "./shared.ts";

export interface Drawn {
  layout: Layout;
  /** Each window's fill, 0 to 100; empty draws BB's plain glyph (no data yet, signed out, an error). */
  fills: readonly number[];
  /** The bars as drawn, worked out once here rather than on every render of the icon. */
  shapes: readonly Shape[];
}

let drawn: Drawn = { layout: "columns", fills: [], shapes: [] };
const listeners = new Set<() => void>();

/** Replaces what is drawn; icons re-render only when it changed. */
export function setDrawn(layout: Layout, fills: readonly number[]): void {
  if (layout === drawn.layout && fills.length === drawn.fills.length && fills.every((f, i) => f === drawn.fills[i])) return;
  drawn = { layout, fills, shapes: geometry(layout, fills) };
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useDrawn = (): Drawn => useSyncExternalStore(subscribe, () => drawn);
