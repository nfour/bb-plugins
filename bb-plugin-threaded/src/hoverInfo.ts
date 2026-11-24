// What the hover card works out: where it sits, its names and numbers, and a thread's family. Pure.
import type { ThreadDetails } from "./shared.ts";

/** Against the sidebar's edge, kept on a narrow screen. */
/**
 * Turns the card's glide on after its first place. The browser has to have seen that place first, or the glide
 * starts from the top of the page.
 */
export function startGlide(card: HTMLElement) {
  void card.offsetHeight;
  const frame = requestAnimationFrame(() => (card.dataset.placed = ""));
  return () => cancelAnimationFrame(frame);
}

export const cardLeft = (edge: number, width: number, screenWidth: number) => Math.max(0, Math.min(edge, screenWidth - width));

/** Where a child card starts: beside its card on the right, or on the left when the right has no room for it. */
export function childEdge(card: { left: number; right: number }, width: number, screenWidth: number, gap = 6) {
  if (card.right + gap + width <= screenWidth) return card.right + gap;
  return Math.max(0, card.left - gap - width);
}

/** Level with its row, moved up only as far as it takes to stay on screen. */
export const cardTop = (rowTop: number, height: number, screenHeight: number, margin = 8) => Math.max(margin, Math.min(rowTop, screenHeight - height - margin));

/** The last two folders of a path, which is the part that tells checkouts apart. */
export function shortPath(path: string | null | undefined) {
  if (!path) return null;
  const parts = path.split(/[\\/]+/).filter(Boolean);
  return parts.length <= 2 ? path : `…/${parts.slice(-2).join("/")}`;
}

type Member = { id: string; parentThreadId: string | null; isArchived?: boolean; updatedAt?: number };

/** The open threads `belongs` picks, most recently updated first. */
function familyOf<T extends Member>(threads: Iterable<T>, belongs: (thread: T) => boolean) {
  const all: T[] = [];
  for (const thread of threads) if (belongs(thread) && !thread.isArchived) all.push(thread);
  all.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  return all;
}

/** A thread's children. */
export function childrenOf<T extends Member>(threads: Iterable<T>, id: string) {
  return familyOf(threads, (thread) => thread.parentThreadId === id);
}

/** A project's top-level threads, the children of a project's card. */
export function projectRootsOf<T extends Member & { projectId: string }>(threads: Iterable<T>, projectId: string) {
  return familyOf(threads, (thread) => thread.projectId === projectId && !thread.parentThreadId);
}

/**
 * When the card's slower reads are due again. A working thread's time moves on every event, so it counts in steps of
 * `REFRESH_STEP`; a turn starting or ending always counts, so the final message is never missed.
 */
export const REFRESH_STEP = 10_000;
export const refreshStamp = (updatedAt: number, working: boolean) =>
  Math.floor(updatedAt / REFRESH_STEP) * 2 + (working ? 1 : 0);

/** How often a working thread's changes and pull requests are read again. */
export const WORK_STEP = 60_000;
export const workStamp = (updatedAt: number, working: boolean) =>
  working ? Math.floor(updatedAt / WORK_STEP) * 2 + 1 : Math.floor(updatedAt / REFRESH_STEP) * 2;

/** The nearest `limit` parents, outermost first. A loop in the data ends the walk. */
export function ancestorsOf<T extends Member>(get: (id: string) => T | undefined, thread: T, limit: number) {
  const found: T[] = [];
  const seen = new Set([thread.id]);
  let at = thread.parentThreadId;
  while (at && found.length < limit && !seen.has(at)) {
    seen.add(at);
    const parent = get(at);
    if (!parent) break;
    found.unshift(parent);
    at = parent.parentThreadId;
  }
  return found;
}

type Point = { x: number; y: number };

/** Whether a move from one point to the next, carried on, lands on the card's near edge. */
export function aimsAtCard(from: Point, to: Point, card: { left: number; top: number; bottom: number }, slack = 8) {
  if (to.x <= from.x || to.x >= card.left) return false;
  const y = to.y + ((to.y - from.y) / (to.x - from.x)) * (card.left - to.x);
  return y >= card.top - slack && y <= card.bottom + slack;
}

const words = (text: string) => text.split(/[-_ ]+/).filter(Boolean).map((word) => word[0]!.toUpperCase() + word.slice(1)).join(" ");

/** `claude-code` as Claude Code. */
export const agentName = (id: string) => words(id);

/** `claude-opus-5-5` as Opus 5.5; a name of any other shape stays as it is. */
export function modelName(model: string | null) {
  if (!model) return null;
  const match = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{6,})?$/.exec(model);
  if (!match) return model;
  return `${words(match[1]!)} ${match[2]}${match[3] ? `.${match[3]}` : ""}`;
}

/** 14356250 as 14.4M. */
export function shortCount(value: number) {
  if (value < 1000) return String(value);
  const [size, unit] = value < 1_000_000 ? [value / 1000, "k"] : [value / 1_000_000, "M"];
  return `${size < 100 ? String(Math.round(size * 10) / 10) : Math.round(size)}${unit}`;
}

export function contextLabel(details: Pick<ThreadDetails, "contextUsed" | "contextWindow">) {
  const { contextUsed: used, contextWindow: size } = details;
  if (used === null) return null;
  return size ? `${shortCount(used)} of ${shortCount(size)} · ${Math.round((used / size) * 100)}%` : shortCount(used);
}

/** How full the context window is, 0 to 1, or null when it is not known. */
export function contextShare(details: Pick<ThreadDetails, "contextUsed" | "contextWindow">) {
  const { contextUsed: used, contextWindow: size } = details;
  return used === null || !size ? null : Math.min(1, Math.max(0, used / size));
}

/** Every thread that works or has something working under it: the sidebar's lit path. */
export function workingPath<T extends { id: string; parentThreadId: string | null }>(threads: Iterable<T>, works: (thread: T) => boolean) {
  const byId = new Map<string, T>();
  for (const thread of threads) byId.set(thread.id, thread);
  const lit = new Set<string>();
  for (const thread of byId.values()) {
    if (!works(thread)) continue;
    let at: T | undefined = thread;
    while (at && !lit.has(at.id)) {
      lit.add(at.id);
      at = at.parentThreadId ? byId.get(at.parentThreadId) : undefined;
    }
  }
  return lit;
}

/** The working path, plus the projects with a thread at work. */
export function workingFacts<T extends { id: string; parentThreadId: string | null; projectId: string; isArchived: boolean }>(threads: Iterable<T>, works: (thread: T) => boolean) {
  const all = [...threads];
  const projects = new Set<string>();
  for (const thread of all) if (!thread.isArchived && works(thread)) projects.add(thread.projectId);
  return { lit: workingPath(all, works), projects };
}

const obj = (value: unknown) => (typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {});
const text = (value: unknown) => (typeof value === "string" && value ? value : null);
const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);

/** What the latest turn request and usage events say about a thread. Each event's data may be missing. */
export function readDetails(request: unknown, usage: unknown, context: unknown, turns: number, turnsCapped: boolean): ThreadDetails {
  const execution = obj(obj(request).execution);
  const window = obj(obj(context).contextWindowUsage);
  return {
    model: text(execution.model),
    effort: text(execution.reasoningLevel),
    mode: text(execution.permissionMode),
    turns,
    turnsCapped,
    contextUsed: count(window.usedTokens),
    contextWindow: count(window.modelContextWindow),
    tokens: count(obj(obj(obj(usage).tokenUsage).total).totalTokens),
  };
}

/** A kept card's title bar. */
export const PIN_BAR = 28;
const PIN_MARGIN = 40;

/** Keeps a kept card's title bar reachable: never above the screen, never fully off a side or the bottom. */
export function clampPin(x: number, y: number, width: number, screenWidth: number, screenHeight: number) {
  return {
    x: Math.round(Math.max(PIN_MARGIN - width, Math.min(x, screenWidth - PIN_MARGIN))),
    y: Math.round(Math.max(0, Math.min(y, screenHeight - PIN_BAR))),
  };
}

/** The style of a kept card; the `min` holds it on screen when the window shrinks, with no listener. */
/** A tooltip: centred above it, under it when there is no room, its arrow on the button however it is pushed. */
export function tooltipPlace(anchor: { left: number; top: number; width: number; bottom: number }, width: number, height: number, screenWidth: number) {
  const gap = 7;
  const edge = 6;
  const mid = anchor.left + anchor.width / 2;
  const left = Math.round(Math.max(edge, Math.min(mid - width / 2, screenWidth - width - edge)));
  const above = anchor.top - height - gap >= edge;
  return { left, top: Math.round(above ? anchor.top - height - gap : anchor.bottom + gap), arrow: Math.round(mid - left), side: above ? "above" : "below" };
}

/** How far a card floated from the sidebar is pushed away from it. */
export const PIN_PUSH = 36;
/** Where a floated card comes to rest: pushed right as far as the window leaves room, never back left. */
export const pushedX = (x: number, width: number, screenWidth: number) => Math.max(x, Math.min(x + PIN_PUSH, screenWidth - width - 8));

export const pinPlace = (x: number, y: number) => ({
  left: `min(${x}px, calc(100vw - ${PIN_MARGIN}px))`,
  top: `min(${y}px, calc(100vh - ${PIN_BAR}px))`,
});

/** The address of one message in a thread, BB's own message link. */
export function messageHref(projectId: string, threadId: string, seq: number, isPersonal: boolean) {
  const thread = encodeURIComponent(threadId);
  const path = isPersonal ? `/threads/${thread}` : `/projects/${encodeURIComponent(projectId)}/threads/${thread}`;
  return `${path}#msg=${seq}`;
}

type Box = { left: number; right: number };
const TIP_GAP = 4;
const TIP_MARGIN = 8;
const TIP_MIN = 240;

/** Where the full message goes: the side of the card with room for it, else the roomier one, never off the window. */
export function tipPlace(card: Box, anchorTop: number, wanted: number, height: number, screenWidth: number, screenHeight: number) {
  const right = screenWidth - card.right - TIP_GAP - TIP_MARGIN;
  const left = card.left - TIP_GAP - TIP_MARGIN;
  const side: "right" | "left" = right >= wanted || right >= left ? "right" : "left";
  const room = side === "right" ? right : left;
  const width = Math.min(wanted, Math.max(TIP_MIN, room), screenWidth - TIP_MARGIN * 2);
  const x = side === "right" ? card.right + TIP_GAP : card.left - TIP_GAP - width;
  return {
    side,
    width,
    left: Math.round(Math.max(TIP_MARGIN, Math.min(x, screenWidth - width - TIP_MARGIN))),
    top: Math.round(Math.max(TIP_MARGIN, Math.min(anchorTop, screenHeight - height - TIP_MARGIN))),
  };
}
