// What a drag or an Alt+arrow means: from the flat items and a pointer position to a list of effects. Pure.
import type { Item } from "./layout.ts";
import { BUSY_STATUSES, isId, type Change, type Section } from "./shared.ts";

export type Effect =
  | { do: "super"; ids: string[] }
  | { do: "order"; projectId: string; ids: string[] }
  | { do: "projects"; ids: string[] }
  | { do: "pin"; id: string; on: boolean }
  | { do: "pinOrder"; id: string; previous: string | null; next: string | null }
  | { do: "settle"; id: string; on: boolean }
  | { do: "parent"; id: string; parent: string | null };

export type Drop = { index: number; edge: "before" | "after" | "on"; effects: Effect[] };

export type DropThread = { id: string; projectId: string; parentThreadId: string | null; isPinned: boolean; status: string };
export type DropContext = {
  /** Settled and not woken since; without it, any settled record counts. */
  isSettled?: (id: string) => boolean;
  thread: (id: string) => DropThread | undefined;
  settled: Readonly<Record<string, number>>;
  superPins: readonly string[];
  projectOrder: readonly string[];
  /** Whether Active is in manual order; in any other sort a position inside it means nothing. */
  manual: boolean;
};

type Place = { zone: "super" } | { zone: "section"; projectId: string; section: Section } | null;

/** The Super Pins group or the project section an item sits in. */
function placeOf(items: readonly Item[], index: number): Place {
  let section: Section | null = null;
  for (let at = index; at >= 0; at -= 1) {
    const item = items[at]!;
    if (item.kind === "super") return { zone: "super" };
    if (item.kind === "section") section ??= item.section;
    if (item.kind === "project") return section ? { zone: "section", projectId: item.projectId, section } : null;
  }
  return null;
}

/** The depth-one ids of the group around `index`, in order. */
function siblings(items: readonly Item[], index: number): string[] {
  let start = index;
  while (start > 0 && (items[start]!.kind === "row" || items[start]!.kind === "stub")) start -= 1;
  const ids: string[] = [];
  for (let at = start + 1; at < items.length; at += 1) {
    const item = items[at]!;
    if (item.kind !== "row" && item.kind !== "stub") break;
    if (item.depth === 1) ids.push(item.id);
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
  if (section === "working") return null;
  if (section === "active" && BUSY_STATUSES.has(thread.status)) return null;
  if (isPinned !== (section === "pinned")) effects.push({ do: "pin", id, on: section === "pinned" });
  if (settled !== (section === "settled")) effects.push({ do: "settle", id, on: section === "settled" });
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
export function resolveDrop(items: readonly Item[], from: number, over: number, fraction: number, context: DropContext): Drop | null {
  if (from === over) return null;
  const dragged = items[from];
  const target = items[over];
  if (!dragged || !target) return null;
  // Needs You follows bb's state: nothing can be dragged into it, out of it or inside it.
  if (target.kind === "needs" || target.kind === "needsRow") return null;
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
    // The Active header is also how a child leaves its parent.
    if (target.section === "active" && thread.parentThreadId !== null) effects.push({ do: "parent", id, parent: null });
    return effects.length > 0 ? { index: over, edge: "on", effects } : null;
  }

  const edge = fraction < 0.25 ? "before" : fraction > 0.75 ? "after" : null;
  if (target.id === id) return null;
  if (edge === null || target.depth > 1) {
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
  if (place.section === "pinned") {
    const at = ids.indexOf(id);
    effects.push({ do: "pinOrder", id, previous: ids[at - 1] ?? null, next: ids[at + 1] ?? null });
  }
  return effects.length > 0 ? { index: over, edge, effects } : null;
}

/** Alt+arrow: the row one place up or down among its depth-one neighbours. */
export function stepDrop(items: readonly Item[], from: number, by: -1 | 1, context: DropContext): Drop | null {
  const item = items[from];
  if ((item?.kind !== "row" && item?.kind !== "stub") || item.depth !== 1) return null;
  for (let at = from + by; at >= 0 && at < items.length; at += by) {
    const near = items[at]!;
    if (near.kind !== "row" && near.kind !== "stub") return null;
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
      default:
        throw new Error("Unknown effect");
    }
  });
}
