// What a drag or an Alt+arrow means: from the flat items and a pointer position to a list of effects. Pure.
import type { Item } from "./layout.ts";
import { isFolderId, isId, type Change, type DragKind, type FolderId, type Section } from "./shared.ts";

export type Effect =
  | { do: "super"; ids: string[] }
  | { do: "order"; projectId: string; ids: string[] }
  | { do: "projects"; ids: string[] }
  | { do: "pin"; id: string; on: boolean }
  | { do: "pinOrder"; id: string; previous: string | null; next: string | null }
  | { do: "settle"; id: string; on: boolean }
  | { do: "parent"; id: string; parent: string | null }
  | { do: "file"; id: string; folder: FolderId | null };

/** `note` says why a drop changes nothing, for the drag to show; such a drop has no effects. */
export type Drop = { index: number; edge: "before" | "after" | "on"; effects: Effect[]; note?: string };

export type DropThread = { id: string; projectId: string; parentThreadId: string | null; isPinned: boolean; status: string };
export type DropContext = {
  /** Settled and not woken since; without it, any settled record counts. */
  isSettled?: (id: string) => boolean;
  thread: (id: string) => DropThread | undefined;
  settled: Readonly<Record<string, number>>;
  /** Which folder each filed thread is in. */
  filed?: Readonly<Record<string, FolderId>>;
  /** Saved manual orders, by parent: a folded parent lists only some of its children. */
  order?: Readonly<Record<string, readonly string[]>>;
  superPins: readonly string[];
  projectOrder: readonly string[];
  /** Whether Active is in manual order; in any other sort a position inside it means nothing. */
  manual: boolean;
  /** The Active sort's name, for saying why a position cannot be kept. */
  sortName?: string;
  /** Kinds of drop the reader switched off. */
  off?: ReadonlySet<DragKind>;
};

/** Which switch an effect of `drop` belongs to. A thread's own id as an order's owner is a parent's child order. */
export function kindOf(effect: Effect, drop: Pick<Drop, "edge">, context: Pick<DropContext, "thread">): DragKind {
  switch (effect.do) {
    case "projects":
      return "projects";
    case "super":
      return "super";
    case "pin":
    case "settle":
    case "file":
      return "sections";
    case "pinOrder":
      return "order";
    case "order":
      return context.thread(effect.projectId) ? "children" : "order";
    case "parent":
      return effect.parent === null ? "unnest" : drop.edge === "on" ? "nest" : "children";
  }
}

/** The drop, or null when it needs a kind the reader switched off. */
function allowed(drop: Drop | null, context: DropContext): Drop | null {
  if (!drop || !context.off || context.off.size === 0) return drop;
  return drop.effects.some((effect) => context.off!.has(kindOf(effect, drop, context))) ? null : drop;
}

type Place = { zone: "super" } | { zone: "section"; projectId: string; section: Section } | null;

/** The Super Pins group or the project section an item sits in. */
function placeOf(items: readonly Item[], index: number): Place {
  let section: Section | null = null;
  for (let at = index; at >= 0; at -= 1) {
    const item = items[at]!;
    if (item.kind === "super") return { zone: "super" };
    if (item.kind === "section") section ??= item.section;
    if ((item.kind === "row" || item.kind === "stub") && item.bare) section ??= item.bare;
    if (item.kind === "project") return section ? { zone: "section", projectId: item.projectId, section } : null;
  }
  return null;
}

/** A drop on a child's edge: the same parent, at that spot. A parent's child order is saved like a project's. */
function siblingDrop(items: readonly Item[], thread: DropThread, targetId: string, over: number, edge: "before" | "after", context: DropContext): Drop | null {
  const parent = context.thread(targetId)?.parentThreadId;
  if (!parent || context.thread(parent)?.projectId !== thread.projectId || wouldLoop(thread.id, parent, context)) return null;
  const ids = new Set<string>();
  for (const item of items) {
    if ((item.kind === "row" || item.kind === "stub") && context.thread(item.id)?.parentThreadId === parent) ids.add(item.id);
  }
  const effects: Effect[] = thread.parentThreadId === parent ? [] : [{ do: "parent", id: thread.id, parent }];
  const next = placed([...ids], thread.id, targetId, edge === "after");
  // Pinned children come first, so a place on the other side of that line cannot be kept.
  const pinned = next.map((id) => context.thread(id)?.isPinned === true);
  if (pinned.some((is, at) => is && at > 0 && !pinned[at - 1])) return { index: over, edge, effects: [], note: "Pinned children stay on top" };
  effects.push({ do: "order", projectId: parent, ids: withUnlisted(context.order?.[parent] ?? [], next) });
  return { index: over, edge, effects };
}

/** The listed ids in their new order, with the saved ones a folded parent does not list left in their places. */
function withUnlisted(saved: readonly string[], listed: readonly string[]) {
  const known = new Set(listed);
  const rest = [...listed];
  const ids = saved.map((id) => (known.has(id) ? rest.shift()! : id));
  return [...ids, ...rest];
}

/** The depth-one ids of the list around `index`. Two lists without headers can touch, so each row says which it is in. */
function siblings(items: readonly Item[], index: number): string[] {
  const inList = (item: Item | undefined) => (item?.kind === "row" || item?.kind === "stub") && item.bare === (items[index] as { bare?: Section }).bare;
  let start = index;
  while (start > 0 && inList(items[start - 1])) start -= 1;
  const ids: string[] = [];
  for (let at = start; at < items.length && inList(items[at]); at += 1) {
    const item = items[at]!;
    if ((item.kind === "row" || item.kind === "stub") && item.depth === 1) ids.push(item.id);
  }
  return ids;
}

const placed = (ids: readonly string[], id: string, anchor: string, after: boolean) => {
  const rest = ids.filter((item) => item !== id);
  rest.splice(rest.indexOf(anchor) + (after ? 1 : 0), 0, id);
  return rest;
};

/** What putting a thread in a section changes; null when that section cannot hold it. */
function intoSection(thread: DropThread, section: Section, context: DropContext): Effect[] | null {
  const { id, isPinned } = thread;
  const settled = context.isSettled ? context.isSettled(id) : context.settled[id] !== undefined;
  const effects: Effect[] = [];
  if (context.superPins.includes(id)) effects.push({ do: "super", ids: context.superPins.filter((item) => item !== id) });
  const folder = isFolderId(section) ? section : null;
  const filed = context.filed?.[id] ?? null;
  // Pinned shows over a folder, and Settled keeps the folder for when the thread wakes: only Active takes it out.
  if (isPinned !== (section === "pinned")) effects.push({ do: "pin", id, on: section === "pinned" });
  if (settled !== (section === "settled")) effects.push({ do: "settle", id, on: section === "settled" });
  if (folder ? filed !== folder : section === "active" && filed !== null) effects.push({ do: "file", id, folder });
  return effects;
}

const wouldLoop = (id: string, parent: string, context: DropContext) => {
  const seen = new Set<string>();
  for (let at: string | null | undefined = parent; at && !seen.has(at); at = context.thread(at)?.parentThreadId) {
    if (at === id) return true;
    seen.add(at);
  }
  return false;
};

function projectDrop(items: readonly Item[], from: number, over: number, fraction: number, context: DropContext): Drop | null {
  const dragged = items[from];
  const target = items[over];
  if (dragged?.kind !== "project" || target?.kind !== "project" || dragged.projectId === target.projectId) return null;
  const after = fraction >= 0.5;
  const shown = items.flatMap((item) => (item.kind === "project" ? [item.projectId] : []));
  const ids = placed(shown, dragged.projectId, target.projectId, after);
  return { index: over, edge: after ? "after" : "before", effects: [{ do: "projects", ids: [...ids, ...context.projectOrder.filter((id) => !ids.includes(id))] }] };
}

/** The drop for a pointer `fraction` of the way down item `over`, or null when nothing would happen there. */
export function resolveDrop(items: readonly Item[], from: number, over: number, fraction: number, context: DropContext, across?: number): Drop | null {
  return allowed(anyDrop(items, from, over, fraction, context, across), context);
}

/**
 * Which part of a row the pointer is on. With `across` (how far right, 0 to 1), the right half nests, short of the
 * row's top and bottom edges, and the left half places above or below by its upper or lower half. Without it (Alt+arrow),
 * the middle nests and the outer quarters place.
 */
export function rowZone(fraction: number, across?: number): "before" | "after" | null {
  if (across === undefined) return fraction < 0.25 ? "before" : fraction > 0.75 ? "after" : null;
  if (across >= 0.5 && fraction >= 0.15 && fraction <= 0.85) return null;
  return fraction < 0.5 ? "before" : "after";
}

function anyDrop(items: readonly Item[], from: number, over: number, fraction: number, context: DropContext, across?: number): Drop | null {
  if (from === over) return null;
  const dragged = items[from];
  const target = items[over];
  if (!dragged || !target) return null;
  // Needs You follows bb's state: nothing can be dragged into it, out of it or inside it.
  if (target.kind === "needs" || target.kind === "needsRow" || target.kind === "divider") return null;
  if (dragged.kind === "project") return projectDrop(items, from, over, fraction, context);
  if (dragged.kind !== "row" && dragged.kind !== "stub") return null;
  const thread = context.thread(dragged.id);
  if (!thread) return null;
  const { id } = thread;
  const inSuper = context.superPins.includes(id);

  if (target.kind === "super") return inSuper ? null : { index: over, edge: "on", effects: [{ do: "super", ids: [...context.superPins, id] }] };
  if (target.kind === "project") return null;

  const place = placeOf(items, over);
  if (target.kind === "section") {
    if (place?.zone !== "section" || place.projectId !== thread.projectId) return null;
    const effects = intoSection(thread, target.section, context);
    if (!effects) return null;
    // A section's header is also how a child leaves its parent; a settled child already stands alone.
    if (target.section !== "settled" && thread.parentThreadId !== null) effects.push({ do: "parent", id, parent: null });
    return effects.length > 0 ? { index: over, edge: "on", effects } : null;
  }

  const edge = rowZone(fraction, across);
  if (target.id === id) return null;
  if (edge !== null && target.depth > 1) return siblingDrop(items, thread, target.id, over, edge, context);
  if (edge === null) {
    if (target.kind !== "row" || thread.parentThreadId === target.id) return null;
    if (context.thread(target.id)?.projectId !== thread.projectId || wouldLoop(id, target.id, context)) return null;
    return { index: over, edge: "on", effects: [{ do: "parent", id, parent: target.id }] };
  }

  const after = edge === "after";
  if (place?.zone === "super") return { index: over, edge, effects: [{ do: "super", ids: placed(inSuper ? context.superPins : [...context.superPins, id], id, target.id, after) }] };
  if (place?.zone !== "section" || place.projectId !== thread.projectId) return null;

  const effects = intoSection(thread, place.section, context);
  if (!effects) return null;
  if (dragged.depth > 1 && thread.parentThreadId !== null && !inSuper) effects.push({ do: "parent", id, parent: null });
  const ids = placed(siblings(items, over), id, target.id, after);
  if (place.section === "active" && context.manual) effects.push({ do: "order", projectId: thread.projectId, ids });
  // A folder keeps its own order, saved under the folder's id.
  if (isFolderId(place.section) && context.manual) effects.push({ do: "order", projectId: place.section, ids });
  if (place.section === "pinned") {
    const at = ids.indexOf(id);
    effects.push({ do: "pinOrder", id, previous: ids[at - 1] ?? null, next: ids[at + 1] ?? null });
  }
  if (effects.length > 0) return { index: over, edge, effects };
  return (place.section === "active" || isFolderId(place.section)) && !context.manual && !context.off?.has("order") ? { index: over, edge, effects: [], note: `Sorted by ${context.sortName ?? "date"}` } : null;
}

/** Where the dragged item would land: beside which item, how deep, and under which parent when it would nest. */
export type Ghost = { anchor: number; place: "before" | "after"; depth: number; parent: number | null };

const isThreadRow = (item: Item | undefined): item is Extract<Item, { kind: "row" | "stub" }> => item?.kind === "row" || item?.kind === "stub";

/** The last row of the family that starts at `index`. */
function familyEnd(items: readonly Item[], index: number) {
  const top = items[index];
  if (!isThreadRow(top)) return index;
  let end = index;
  while (isThreadRow(items[end + 1]) && (items[end + 1] as { depth: number }).depth > top.depth) end += 1;
  return end;
}

/** What the list shows for a drop, read from the same items the drop was resolved on. */
export function ghostOf(items: readonly Item[], from: number, drop: Drop): Ghost | null {
  const target = items[drop.index];
  const dragged = items[from];
  if (!target || !dragged) return null;
  if (dragged.kind === "project") {
    if (drop.edge === "before") return { anchor: drop.index, place: "before", depth: 0, parent: null };
    let end = drop.index;
    while (end + 1 < items.length && items[end + 1]!.kind !== "project") end += 1;
    return { anchor: end, place: "after", depth: 0, parent: null };
  }
  if (target.kind === "super") {
    let end = drop.index;
    while (isThreadRow(items[end + 1])) end += 1;
    return { anchor: end, place: "after", depth: 1, parent: null };
  }
  if (target.kind === "section") return { anchor: drop.index, place: "after", depth: 1, parent: null };
  if (!isThreadRow(target)) return null;
  if (drop.edge === "on") return { anchor: drop.index, place: "after", depth: target.depth + 1, parent: drop.index };
  if (drop.edge === "before") return { anchor: drop.index, place: "before", depth: target.depth, parent: null };
  return { anchor: familyEnd(items, drop.index), place: "after", depth: target.depth, parent: null };
}

/** Alt+arrow: the row one place up or down among its depth-one neighbours. */
export function stepDrop(items: readonly Item[], from: number, by: -1 | 1, context: DropContext): Drop | null {
  const item = items[from];
  if ((item?.kind !== "row" && item?.kind !== "stub") || item.depth !== 1) return null;
  for (let at = from + by; at >= 0 && at < items.length; at += by) {
    const near = items[at]!;
    if ((near.kind !== "row" && near.kind !== "stub") || near.bare !== item.bare) return null;
    if (near.depth === 1) return resolveDrop(items, from, at, by < 0 ? 0 : 1, context);
  }
  return null;
}

/** The saved-state part of an effect, applied at once on the page. Pins and parents arrive through bb. */
export function changeOf(effect: Effect, now: number): Change | null {
  switch (effect.do) {
    case "super":
      return { kind: "super", ids: effect.ids };
    case "order":
      return { kind: "order", projectId: effect.projectId, ids: effect.ids };
    case "projects":
      return { kind: "projectOrder", ids: effect.ids };
    case "settle":
      return { kind: "settle", id: effect.id, at: effect.on ? now : null };
    case "file":
      return { kind: "file", id: effect.id, folder: effect.folder };
    default:
      return null;
  }
}

const MAX_EFFECTS = 8;
const MAX_IDS = 5000;
const idList = (value: unknown) => {
  if (!Array.isArray(value) || value.length > MAX_IDS || !value.every(isId)) throw new Error("Expected a list of ids");
  return [...new Set(value as string[])];
};
const idOrNull = (value: unknown) => {
  if (value !== null && !isId(value)) throw new Error("Expected an id or null");
  return value as string | null;
};
const anId = (value: unknown) => {
  if (!isId(value)) throw new Error("Expected an id");
  return value;
};
const aBoolean = (value: unknown) => {
  if (typeof value !== "boolean") throw new Error("Expected a boolean");
  return value;
};

/** Effects from the page, which the backend does not trust. */
export function readEffects(value: unknown): Effect[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_EFFECTS) throw new Error("Expected a short list of effects");
  return value.map((raw): Effect => {
    if (typeof raw !== "object" || raw === null) throw new Error("Expected an effect");
    const effect = raw as Record<string, unknown>;
    switch (effect.do) {
      case "super":
        return { do: "super", ids: idList(effect.ids) };
      case "order":
        return { do: "order", projectId: anId(effect.projectId), ids: idList(effect.ids) };
      case "projects":
        return { do: "projects", ids: idList(effect.ids) };
      case "pin":
        return { do: "pin", id: anId(effect.id), on: aBoolean(effect.on) };
      case "pinOrder":
        return { do: "pinOrder", id: anId(effect.id), previous: idOrNull(effect.previous), next: idOrNull(effect.next) };
      case "settle":
        return { do: "settle", id: anId(effect.id), on: aBoolean(effect.on) };
      case "parent":
        return { do: "parent", id: anId(effect.id), parent: idOrNull(effect.parent) };
      case "file":
        if (effect.folder !== null && !isFolderId(effect.folder)) throw new Error("Expected a folder id or null");
        return { do: "file", id: anId(effect.id), folder: effect.folder };
      default:
        throw new Error("Unknown effect");
    }
  });
}
