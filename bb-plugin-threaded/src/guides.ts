// Guide lines: which pieces of the tree are on a working thread's path, worked out from the list alone so a
// row scrolled out of the window cannot break a line. Only the rows whose pieces changed are woken.
import type { Item } from "./layout.ts";

type Nested = Extract<Item, { kind: "row" | "stub" }>;
type ThreadLink = { id: string; parentThreadId?: string | null };

/**
 * What a row's lines show, as a string so an unchanged row compares equal:
 * "<above><below><elbow>:<rail levels on the path>", the first three 0 or 1. `above` is its own line down to its elbow.
 * A trailing "^" lights the line from its icon down to its children.
 */
export type Paint = string;
export const QUIET: Paint = "000:";

/** The row itself is on a working path: it works, or something under it does. */
export const onPath = (paint: Paint) => paint[2] === "1";

/** Each thread with a working thread at or under it. */
export function livePaths(threads: Iterable<ThreadLink>, working: (id: string) => boolean): Set<string> {
  const parents = new Map<string, string>();
  const started: string[] = [];
  for (const thread of threads) {
    if (thread.parentThreadId) parents.set(thread.id, thread.parentThreadId);
    if (working(thread.id)) started.push(thread.id);
  }
  const live = new Set<string>();
  for (const id of started) {
    let at: string | undefined = id;
    while (at !== undefined && !live.has(at)) {
      live.add(at);
      at = parents.get(at);
    }
  }
  return live;
}

/**
 * Walks up the list. A line is on the path from a live row to its parent, so a trunk is coloured down to its
 * lowest live child and no further; a row the trunk merely passes keeps a quiet elbow.
 * A folded row counts as live when something working sits under it.
 */
export function derivePaint(items: readonly Item[], working: (id: string) => boolean, live: ReadonlySet<string>): Map<string, Paint> {
  const paint = new Map<string, Paint>();
  const trunk = new Set<number>();
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index]!;
    if (item.kind !== "row" && item.kind !== "stub") {
      trunk.clear();
      continue;
    }
    const nested: Nested = item;
    const self = working(nested.id) || (nested.kind === "row" && nested.folded && live.has(nested.id));
    const onPath = self || trunk.has(nested.depth + 1);
    const below = trunk.has(nested.depth);
    const drop = trunk.has(nested.depth + 1) ? "^" : "";
    if (nested.depth === 1 && onPath) paint.set(nested.key, `001:${drop}`);
    if (nested.depth >= 2 && (onPath || below || nested.rails)) {
      const rails = (nested.rails ? nested.rails.split(",") : []).filter((level) => trunk.has(Number(level)));
      const value = `${onPath || below ? 1 : 0}${below ? 1 : 0}${onPath ? 1 : 0}:${rails.join(",")}${drop}`;
      if (value !== QUIET) paint.set(nested.key, value);
    }
    for (const level of [...trunk]) if (level > nested.depth) trunk.delete(level);
    if (onPath || below) trunk.add(nested.depth);
  }
  return paint;
}

// A line runs down from the centre of its parent's status icon.
const railAt = (level: number) => `calc(1px + ${level - 1} * var(--threaded-indent))`;
const ink = (on: boolean) => {
  const color = on ? "var(--threaded-guide-live)" : "var(--threaded-line-solid)";
  return `linear-gradient(${color}, ${color})`;
};

/** A row's lines as one background. Every ink is solid, because a line runs 1px into the next row and a see-through one would show darker there. */
/** `litOnly` leaves out the resting pieces, for the glow drawn over the lit ones. */
export function guideBackground(depth: number, rails: string | undefined, more: boolean | undefined, paint: Paint, opens?: boolean, litOnly = false): string {
  const lightDrop = paint.endsWith("^");
  const [flags = "000", onRails = ""] = paint.replace("^", "").split(":");
  const lit = new Set(onRails ? onRails.split(",") : []);
  const pieces: string[] = [];
  const add = (on: boolean, place: string) => {
    if (on || !litOnly) pieces.push(`${ink(on)} ${place}`);
  };
  if (depth === 1) {
    // A root thread's elbow starts at the project's outer line.
    add(flags[2] === "1", `2px var(--threaded-mid) / var(--threaded-elbow-reach) 1px no-repeat`);
  } else {
    for (const level of rails ? rails.split(",") : []) add(lit.has(level), `${railAt(Number(level))} 0 / 1px 100% no-repeat`);
    const x = railAt(depth);
    add(flags[0] === "1", `${x} 0 / 1px calc(var(--threaded-mid) + 1px) no-repeat`);
    add(flags[2] === "1", `calc(${x} + 1px) var(--threaded-mid) / var(--threaded-elbow-reach) 1px no-repeat`);
    if (more) add(flags[1] === "1", `${x} calc(var(--threaded-mid) + 1px) / 1px calc(var(--threaded-row-height) - var(--threaded-mid)) no-repeat`);
  }
  if (opens) add(lightDrop, `${railAt(depth + 1)} calc(var(--threaded-mid) + var(--threaded-drop)) / 1px calc(var(--threaded-row-height) - var(--threaded-mid) - var(--threaded-drop) + 1px) no-repeat`);
  return pieces.join(", ");
}

/** The current paint per row key; waking a row only when its own string changed. */
export function createGuidePaint() {
  let current = new Map<string, Paint>();
  const listeners = new Map<string, Set<() => void>>();
  return {
    get: (key: string): Paint => current.get(key) ?? QUIET,
    subscribe(key: string, listener: () => void) {
      let set = listeners.get(key);
      if (!set) listeners.set(key, (set = new Set()));
      set.add(listener);
      return () => {
        set.delete(listener);
        if (set.size === 0 && listeners.get(key) === set) listeners.delete(key);
      };
    },
    /** Returns the keys that changed. */
    update(next: Map<string, Paint>) {
      const changed: string[] = [];
      for (const [key, value] of next) if (current.get(key) !== value) changed.push(key);
      for (const key of current.keys()) if (!next.has(key)) changed.push(key);
      current = next;
      for (const key of changed) listeners.get(key)?.forEach((listener) => listener());
      return changed;
    },
  };
}

export const guidePaint = createGuidePaint();
