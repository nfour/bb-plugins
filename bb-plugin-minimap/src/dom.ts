/** BB's timeline DOM, as found in bb-app 0.49. Undocumented: see AGENTS.md. */
export interface Timeline {
  scroller: HTMLElement;
  /** `[data-timeline-items]`: the mounted rows and the windowing spacers. */
  items: HTMLElement;
  /** The scroller's one child: a box as tall as the content. */
  frame: HTMLElement;
}

/** The class of the empty element Minimap's rail item leaves in BB's rail, which marks the pane as mounted from there. */
export const ANCHOR = "minimap-anchor";

/** Whether the scroller's pane has Minimap's rail item beside it. Side-panel transcripts have no rail. */
export function hasRail(scroller: Element): boolean {
  return Boolean(scroller.parentElement?.querySelector(`:scope > [data-scroll-overlay] .${ANCHOR}`));
}

/** The scroller of the pane whose rail holds `anchor`: the rail's layer lies beside it. */
function paneScroller(anchor: Element): HTMLElement | null {
  return anchor.closest("[data-scroll-overlay]")?.parentElement?.querySelector<HTMLElement>(":scope > [data-page-scroll-viewport]") ?? null;
}

/**
 * The scroller showing `threadId`, or null while it has not mounted: the one of `anchor`'s pane, or without an anchor one
 * that has no rail (a rail's own strip looks after the others).
 */
export function findTimeline(threadId: string, anchor?: Element): Timeline | null {
  const own = `[data-timeline-row-id^="${CSS.escape(threadId)}:"]`;
  let scroller: HTMLElement | null | undefined;
  if (anchor) {
    const pane = paneScroller(anchor);
    scroller = pane?.querySelector(own) ? pane : null;
  } else {
    for (const row of document.querySelectorAll(own)) {
      const found = row.closest<HTMLElement>("[data-page-scroll-viewport]");
      if (found && !hasRail(found)) {
        scroller = found;
        break;
      }
    }
  }
  const items = scroller?.querySelector<HTMLElement>("[data-timeline-items]");
  const frame = scroller?.firstElementChild;
  if (!scroller || !items || !(frame instanceof HTMLElement)) return null;
  return { scroller, items, frame };
}

/** The mounted rows, top to bottom. The windowing spacers between them are skipped. */
export function mountedRows(items: HTMLElement): HTMLElement[] {
  const rows: HTMLElement[] = [];
  for (const child of items.children) {
    if (child instanceof HTMLElement && child.dataset.timelineRowId !== undefined) rows.push(child);
  }
  return rows;
}

export function rowById(items: HTMLElement, id: string): HTMLElement | null {
  for (const row of mountedRows(items)) if (row.dataset.timelineRowId === id) return row;
  return null;
}

/** A user message's width as a share of the message column: its bubble hugs its text. */
export function bubbleShare(row: HTMLElement): number {
  const column = row.querySelector<HTMLElement>("[data-message-column]");
  const bubble = column?.firstElementChild;
  if (!column || !(bubble instanceof HTMLElement)) return 1;
  const full = column.getBoundingClientRect().width;
  return full > 0 ? Math.min(1, bubble.getBoundingClientRect().width / full) : 1;
}
