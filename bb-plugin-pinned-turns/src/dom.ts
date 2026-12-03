import { dataIdOf, jumpOffset } from "./model.ts";

/** BB's timeline DOM, as found in bb-app 0.47 and rechecked on 0.50.1. Undocumented: see AGENTS.md. */
export interface Timeline {
  scroller: HTMLElement;
  /** `[data-timeline-items]`: the mounted rows and the windowing spacers. */
  items: HTMLElement;
  /** The scroller's one child: a box as tall as the content, where the bar's row sticks. */
  frame: HTMLElement;
}

/** The scroller showing `threadId`, or null while it has not mounted. */
export function findTimeline(threadId: string): Timeline | null {
  const row = document.querySelector(`[data-timeline-row-id^="${CSS.escape(threadId)}:"]`);
  const scroller = row?.closest<HTMLElement>("[data-page-scroll-viewport]");
  const items = scroller?.querySelector<HTMLElement>("[data-timeline-items]");
  const frame = scroller?.firstElementChild;
  if (!scroller || !items || !(frame instanceof HTMLElement)) return null;
  return { scroller, items, frame };
}

/** Whether more than one thread timeline is on the page (a split workspace). */
export function severalTimelines(): boolean {
  return document.querySelectorAll("[data-page-scroll-viewport]").length > 1;
}

/** The mounted rows, top to bottom. The windowing spacers between them are skipped. */
export function mountedRows(items: HTMLElement): HTMLElement[] {
  const rows: HTMLElement[] = [];
  for (const child of items.children) {
    if (child instanceof HTMLElement && child.dataset.timelineRowId !== undefined) rows.push(child);
  }
  return rows;
}

/**
 * The rank of the row a mounted row stands for, walking back to the nearest row
 * the timeline knows when it is one BB made up (and the data has no id for).
 */
export function rankOfRow(rows: readonly HTMLElement[], at: number, rank: ReadonlyMap<string, number>): number | null {
  for (let i = at; i >= 0; i--) {
    const found = rank.get(dataIdOf(rows[i]!.dataset.timelineRowId!));
    if (found !== undefined) return found;
  }
  return null;
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

/** The class BB puts on a row it has revealed, right after its last scroll (bb-app 0.51). */
const REVEALED = "bb-search-flash";
/** A reveal that reads older history on the way takes a while; past this it is not coming. */
const REVEAL_WAIT_MS = 15_000;

export type Landing = "landed" | "timeout" | "cancelled";

/**
 * BB's reveal leaves a row 16px below the scroller's top, partly under the bar. Wait for its last
 * scroll of row `id` and move the row down to the bar's clearance, before that frame is drawn. The
 * reader's own input ends the wait, and so does the returned canceller.
 */
export function landAfterReveal(scroller: HTMLElement, id: string, done: (outcome: Landing) => void): () => void {
  const inputs = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
  const end = (outcome: Landing) => {
    watch.disconnect();
    window.clearTimeout(timer);
    for (const name of inputs) window.removeEventListener(name, stop, { capture: true });
    done(outcome);
  };
  const stop = (event: Event) => {
    if (event.isTrusted) end("cancelled");
  };
  const watch = new MutationObserver((records) => {
    for (const { target } of records) {
      if (!(target instanceof HTMLElement) || target.dataset.timelineRowId !== id || !target.classList.contains(REVEALED)) continue;
      // BB's scroll keeper (0.48) writes a scroll it cannot explain back to the bottom while it is
      // attached there; a wheel event on the scroller marks the next 150ms as the reader's input.
      scroller.dispatchEvent(new WheelEvent("wheel", { bubbles: true }));
      scroller.scrollTop += jumpOffset(target.getBoundingClientRect().top, scroller.getBoundingClientRect().top);
      end("landed");
      return;
    }
  });
  watch.observe(scroller, { subtree: true, attributes: true, attributeFilter: ["class"] });
  const timer = window.setTimeout(() => end("timeout"), REVEAL_WAIT_MS);
  for (const name of inputs) window.addEventListener(name, stop, { capture: true, passive: true });
  return () => end("cancelled");
}
