/**
 * The only file that knows BB's markup (bb-app 0.49 and 0.50.1, undocumented): a timeline scroller
 * `[data-page-scroll-viewport]` holds rows `[data-timeline-row-id]` (the first one's id starts with the thread's id)
 * inside a row list `[data-timeline-row-list]`, and after the list comes BB's "Working..." line. A rename here makes
 * the plugin do nothing.
 */
import { threadOf } from "./model.ts";

const ROW = "data-timeline-row-id";
const SCROLLER = "[data-page-scroll-viewport]";
const ROW_LIST = "[data-timeline-row-list]";
/** What an added node may hold that is worth a look: rows (their children too) and a scroller. */
export const WATCHED = `[${ROW}],${SCROLLER}`;

/** Each timeline on the page: one, or one per pane of a split workspace. */
export function scrollers(): Element[] {
  return [...document.querySelectorAll(SCROLLER)];
}

/** Whether an added node is, or holds, a timeline or one of its rows: somewhere a thread may have just been opened. */
export function mayHoldThinking(node: Node): boolean {
  return node instanceof Element && (node.matches(WATCHED) || node.querySelector(WATCHED) !== null);
}

/** The id of the thread a timeline shows, read off its first row. */
export function paneThread(scroller: Element): string | null {
  const first = scroller.querySelector(`[${ROW}]`)?.getAttribute(ROW);
  return first ? threadOf(first) : null;
}

/**
 * The box that holds a timeline's rows and, after them, BB's "Working..." line (and the live "Thinking…" line): the
 * nearest ancestor of the row list that has at least two children after the branch the list is in. A node added
 * as its last child sits right under that line.
 */
export function timelineTail(scroller: Element): Element | null {
  const list = scroller.querySelector(ROW_LIST);
  if (!list) return null;
  for (let branch: Element = list; branch.parentElement && branch.parentElement !== scroller; branch = branch.parentElement) {
    const parent = branch.parentElement;
    const kids = [...parent.children];
    if (kids.length - kids.indexOf(branch) - 1 >= 2) return parent;
  }
  return null;
}

/** The toggle of the line just before a thinking box, when that line has one: BB's live "Thinking…" line, which shows the thought the box already shows. */
export function lineToggleBefore(host: Element): HTMLElement | null {
  return host.previousElementSibling?.querySelector<HTMLElement>("button[aria-expanded]") ?? null;
}

/** Whether a click landed on the toggle of the line before some thinking box on the page. */
export function onBoxedLineToggle(target: EventTarget | null, hosts: Iterable<Element>): boolean {
  if (!(target instanceof Element)) return false;
  const toggle = target.closest("button[aria-expanded]");
  if (!toggle) return false;
  for (const host of hosts) if (lineToggleBefore(host) === toggle) return true;
  return false;
}

/** The tab is in the background. */
export const away = (): boolean => document.hidden;
