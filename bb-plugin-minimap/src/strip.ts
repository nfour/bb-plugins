import {
  EMPTY_LAYOUT,
  KINDS,
  buildLayout,
  estimateLead,
  inScrollerPixels,
  foldedHeights,
  dataIdOf,
  kindOfDomId,
  ownOf,
  scaleFor,
  shadeAlpha,
  type Kind,
  type Layout,
  type Measure,
  type Mounted,
} from "./model.ts";
import { bubbleShare, findTimeline, mountedRows, type Timeline } from "./dom.ts";
import type { Rows } from "./timeline.ts";
import { recall, remember } from "./remember.ts";
import { boxAt, boxesOf } from "./boxes.ts";
import { createPainter } from "./painter.ts";
import { createSteering } from "./steering.ts";
import { createTip, type TipConfig } from "./tip.ts";
import { inBackground } from "./tab.ts";

export interface Options {
  /** Hide the scroller's own scrollbar while the strip shows; the strip takes its place. */
  hideScrollbar: boolean;
  /** Hide BB's thread-index button; off, it is moved to the left of the strip. */
  hideToc: boolean;
  /** The strip's width in px. */
  width: number;
  /** Keep the strip, at `narrowWidth`, on a window too narrow for `width`, instead of handing back to the scrollbar. */
  keepNarrow: boolean;
  narrowWidth: number;
  /** Take the strip away while the thread fits on screen with nothing to scroll, as the scrollbar goes. */
  hideWhenFits: boolean;
  /** Show a note with the row under the pointer. */
  hoverPreview: boolean;
  /** The note's look and motion: rows of context above and below (0 to 6), lines of text per row (1 to 6), whether it glides, glide time in ms, softness in px, and the least ms between rows. */
  hoverContext: number;
  hoverLines: number;
  hoverAnimate: boolean;
  hoverSlideMs: number;
  hoverBlur: number;
  hoverDelay: number;
  /** Which kinds of rectangle are drawn, and a colour for each ("" is the theme's). */
  show: Record<Kind, boolean>;
  colors: Record<Kind, string>;
  /** Draw the slider over what is on screen. */
  showOutline: boolean;
  /** Dim the strip until the pointer is over it. */
  fadeIdle: boolean;
  edgeShadow: boolean;
  /** A click glides to its place instead of jumping. */
  clickSmooth: boolean;
  /** The wheel over the strip glides and adds up. */
  wheelSmooth: boolean;
  /** Percent of the wheel's own distance the wheel over the strip scrolls. */
  wheelSpeed: number;
  /** Whether the shade also falls across the strip. */
  edgeOver: boolean;
  /** The shade starts at the right edge of the strip, not its left. */
  edgeRight: boolean;
  /** The shade is not drawn while the theme is light. */
  edgeDarkOnly: boolean;
  /** The shade is the theme's background colour, not black. */
  edgeTheme: boolean;
  /** 0 to 1: how dark the shade is. */
  edgeStrength: number;
  /** Percent of the strip's width the shade reaches. */
  edgeReach: number;
  /** 0 to 1: the strip's opacity, and with fading on the one it returns to under the pointer. */
  opacity: number;
  /** 0 to 1: the opacity while faded. */
  idleOpacity: number;
  /** With the native scrollbar kept: stop BB fading it out after scrolling. */
  keepScrollbar: boolean;
  /** The viewport slider's look: round corners, line strength 0 to 1, thickness in px, "#rrggbb" or "" for the theme. */
  sliderRound: boolean;
  sliderOpacity: number;
  sliderThickness: number;
  sliderColor: string;
}

export interface Strip {
  /** Called when the scroller holds history the strip has no rows for (true) and when it has caught up (false). */
  onNeed(callback: (need: boolean) => void): void;
  /** Called when the strip starts or stops being on screen (too narrow a window, or taken away). */
  onShown(callback: (shown: boolean) => void): void;
  setRows(rows: Rows): void;
  setOptions(options: Options): void;
  dispose(): void;
}

/** What a native scrollbar takes at the edge when it is kept. */
const BAR_ROOM = 10;
/** Where a kept native scrollbar's track starts and ends, inside the scroller: the strip is inset by this much at the top and bottom so its slider moves in step with the scrollbar's thumb. */
const BAR_INSET = 11;
/** The least gap between the message column and the strip, or the strip is left out. */
const MIN_GAP = 8;
/** Scroller pixels of unread history above the first row that are tolerated before older pages are fetched for it (estimates are never exact). */
const LEAD_SLACK = 120;
/** A pass (reading the page, drawing) happens at most this often while the thread is changing. */
const PASS_EVERY_MS = 250;
/** How many passes in a row may find no list before the search slows to once a second. */
const MISSED_QUICK = 12;
/** After a scroll stops, rows that mounted along the way are read once. */
const SCROLL_IDLE_MS = 140;

const CLASS = "minimap";

/**
 * The strip beside one thread's timeline: one canvas drawn when the thread's shape
 * changes, and a slider moved by its position as it scrolls. Nothing here runs per
 * keystroke or per frame of a scroll except the slider's one move; the rows are
 * read when the page reports a size change (at most four times a second) and once a scroll
 * has stopped.
 */
/** `anchor` is the pane's rail anchor; without one the strip is for a timeline that has no rail (see `findTimeline`). */
export function createStrip(threadId: string, initial: Options, anchor?: Element): Strip {
  let options = initial;
  let rows: Rows | null = null;
  let timeline: Timeline | null = null;
  let host: HTMLDivElement | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let view: HTMLDivElement | null = null;
  let probes: Partial<Record<Kind, HTMLElement>> = {};
  let colors: Record<Kind, string> | null = null;
  let observer: ResizeObserver | null = null;
  let layout: Layout = EMPTY_LAYOUT;
  /**
   * Scroller pixels above the first row the data holds: older history that this strip has no
   * rows for (a page not read, or one BB has loaded since). Exact whenever the first row is on
   * screen, estimated from the first time anything is, and kept between: the scroller's own
   * estimate for it keeps changing as rows are measured, and the strip should not move with it.
   */
  let lead = 0;
  let leadFor = "";
  const leadOf = (mounted: Mounted[]): number => {
    const items = rows?.items ?? [];
    if (!rows || !rows.hasOlder || items.length === 0) return (lead = 0);
    const top = mounted.find((row) => row.rank === 0 && !row.id.includes(":work-summary:"));
    if (top) {
      lead = top.y;
      leadFor = items[0]!.id;
    } else if (items[0]!.id !== leadFor) {
      // Nothing known about the first row yet: a guess from the first row on screen, until it is seen.
      const guess = estimateLead(items, mounted);
      if (guess !== null) {
        lead = guess;
        leadFor = items[0]!.id;
      }
    }
    return lead;
  };

  let shownCallback: ((shown: boolean) => void) | null = null;
  let needed = false;
  let needCallback: ((need: boolean) => void) | null = null;
  let shown = false;
  /** What the strip has written to the scroller's `scrollbar-width`: "" nothing, or "none" / "auto". */
  let barHidden = "";
  let barKept = false;
  // Returning to a thread starts from the sizes its strip learned last time; the first pass drops them if the column's width has changed.
  const recalled = recall(threadId);
  const cache = new Map<string, Measure>(recalled?.cache);
  let columnWidth = recalled?.columnWidth ?? 0;
  let disposed = false;
  // `localStorage["minimap:debug"]` leaves the last layout on `window.__minimap` for inspection.
  const debug = localStorage.getItem("minimap:debug") !== null;
  let passes = 0;

  // What the last pass put on the strip, so an unchanged value is not written again.
  const drawn = { top: -1, right: -1, height: -1, hostW: -1 };
  /** The width the strip has now: `options.width`, or the narrow one on a window too small for it. */
  let width = options.width;
  let scale = 0.1;
  /** The strip's own height: the scroller's, less the insets while the native scrollbar is kept. */
  let stripH = 0;
  const painter = createPainter();

  /** ---- attaching ---- */

  const detach = () => {
    tip.detach();
    observer?.disconnect();
    timeline?.scroller.removeEventListener("scroll", onScroll);
    host?.remove();
    freeOverlay();
    if (timeline && barHidden !== "") timeline.scroller.style.removeProperty("scrollbar-width");
    if (timeline && barKept) timeline.scroller.style.removeProperty("scrollbar-color");
    barHidden = "";
    barKept = false;
    timeline = host = canvas = view = observer = null;
    probes = {};
    colors = null;
    if (shown) shownCallback?.(false);
    shown = false;
    painter.forget();
    drawn.hostW = -1;
    drawn.top = drawn.right = drawn.height = -1;
  };

  /** A colour probe finished its 1ms fade: the theme changed under the strip, so its colours are read again. */
  const onInk = (event: TransitionEvent) => {
    if (event.propertyName !== "color" || !(event.target instanceof HTMLElement) || !event.target.classList.contains(`${CLASS}-ink`)) return;
    colors = null;
    request();
  };

  const attach = () => {
    if (timeline && host && timeline.scroller.isConnected && timeline.items.isConnected && host.parentElement === timeline.scroller.parentElement) return;
    detach();
    const found = findTimeline(threadId, anchor);
    const parent = found?.scroller.parentElement;
    if (!found || !parent) return;
    timeline = found;
    host = document.createElement("div");
    host.className = CLASS;
    // The keyword is built from two strings: written whole, the plugin build would turn the word
    // anywhere in this folder into a page-wide rule that BB's own elements match.
    host.style.setProperty("--minimap-pos", ["abs", "olute"].join(""));
    host.dataset.off = "";
    host.setAttribute("role", "presentation");
    canvas = document.createElement("canvas");
    canvas.className = `${CLASS}-canvas`;
    view = document.createElement("div");
    view.className = `${CLASS}-view`;
    host.append(canvas, view);
    for (const kind of KINDS) {
      const probe = document.createElement("i");
      probe.className = `${CLASS}-ink`;
      probe.dataset.kind = kind;
      host.append(probe);
      probes[kind] = probe;
    }
    applyOptions();
    parent.append(host);
    found.scroller.addEventListener("scroll", onScroll, { passive: true });
    tip.attach(host);
    host.addEventListener("pointerdown", steering.onPointerDown);
    host.addEventListener("wheel", steering.onWheel, { passive: false });
    observer = new ResizeObserver(() => request());
    // A rebuilt scroller or list is seen here too: an observed element that leaves the page reports a size of nothing.
    observer.observe(found.frame);
    observer.observe(found.scroller);
    observer.observe(found.items);
    host.addEventListener("transitionend", onInk);
    request();
  };

  /**
   * BB's layer over the timeline (the thread context card, and the rail with the thread index) lies above the strip at the right
   * edge, so it is drawn in by the strip's room. Its thread-index button can be removed from view as well.
   */
  let overlay: HTMLElement | null = null;
  const freeOverlay = () => {
    overlay?.removeAttribute("data-minimap-toc");
    overlay?.style.removeProperty("margin-right");
    overlay = null;
  };
  const placeOverlay = (parent: HTMLElement, room: number) => {
    const found = room > 0 ? parent.querySelector<HTMLElement>(":scope > [data-scroll-overlay]") : null;
    if (found !== overlay) freeOverlay();
    if (!found) return;
    overlay = found;
    const margin = `${room}px`;
    if (overlay.style.marginRight !== margin) overlay.style.marginRight = margin;
    if (options.hideToc) overlay.dataset.minimapToc = "hide";
    else delete overlay.dataset.minimapToc;
  };

  /** What the options change on the strip itself; the rest is read by the next pass. */
  const applyOptions = () => {
    if (!host) return;
    for (const kind of KINDS) probes[kind]?.style.setProperty("color", options.colors[kind]);
    colors = null;
    host.style.setProperty("--minimap-opacity", String(options.opacity));
    host.style.setProperty("--minimap-idle", String(options.idleOpacity));
    if (options.edgeShadow) host.dataset.cast = options.edgeRight ? "right" : "strip";
    else delete host.dataset.cast;
    if (options.edgeOver) host.dataset.layer = "over";
    else delete host.dataset.layer;
    if (options.edgeDarkOnly) host.dataset.dark = "";
    else delete host.dataset.dark;
    if (options.edgeTheme) host.dataset.tone = "theme";
    else delete host.dataset.tone;
    host.style.setProperty("--minimap-shade", String(shadeAlpha(options.edgeStrength)));
    host.style.setProperty("--minimap-reach", String(options.edgeReach / 100));
    if (options.fadeIdle) host.dataset.fade = "";
    else delete host.dataset.fade;
    host.style.setProperty("--minimap-slider-color", options.sliderColor || "var(--foreground)");
    host.style.setProperty("--minimap-slider-strength", `${Math.round(options.sliderOpacity * 100)}%`);
    host.style.setProperty("--minimap-slider-thickness", `${options.sliderThickness}px`);
    host.style.setProperty("--minimap-slider-radius", options.sliderRound ? "3px" : "0");
    if (options.showOutline) delete host.dataset.flat;
    else host.dataset.flat = "";
  };

  /** ---- one pass: read the page, lay the rectangles out, draw ---- */

  let passTimer = 0;
  /** Passes in a row that found no list to draw beside. */
  let missed = 0;
  let lastPass = 0;
  /** Asks for a pass; an `urgent` one (an option moved) does not wait out the pause between passes, so a dragged control is followed. */
  const request = (urgent = false) => {
    if (disposed) return;
    if (passTimer !== 0) {
      if (!urgent) return;
      window.clearTimeout(passTimer);
    }
    passTimer = window.setTimeout(() => {
      passTimer = 0;
      requestAnimationFrame(pass);
    }, urgent ? 0 : Math.max(0, lastPass + PASS_EVERY_MS - performance.now()));
  };

  const pass = () => {
    lastPass = performance.now();
    attach();
    const t = timeline;
    if (!t || !host || !canvas || !view || disposed) {
      // The page has not drawn the thread's list (yet, or any more): ask again, quickly at first and then once a second.
      if (!t && !disposed) {
        missed++;
        window.setTimeout(look, missed < MISSED_QUICK ? 0 : 1000);
      }
      return;
    }
    missed = 0;
    const { scroller, items, frame } = t;
    const parent = scroller.parentElement!;
    const itemsRect = items.getBoundingClientRect();
    const scrollerRect = scroller.getBoundingClientRect();
    // Heights follow the column's width; a change of window width makes what was measured wrong.
    if (Math.abs(itemsRect.width - columnWidth) > 2) {
      columnWidth = itemsRect.width;
      cache.clear();
    }
    width = options.width;
    // The strip hugs the right edge like a scrollbar.
    const right = options.hideScrollbar ? 0 : BAR_ROOM;
    const gap = scroller.clientWidth - right - options.width - (itemsRect.right - scrollerRect.left);
    let fits = gap >= MIN_GAP;
    // Too narrow for the full strip: the narrow one stays, over the edge of the column if it must, when asked to.
    if (!fits && options.keepNarrow) {
      fits = true;
      width = options.narrowWidth;
    }
    if (fits && options.hideWhenFits && scroller.scrollHeight <= scroller.clientHeight + 1) fits = false;
    if (drawn.hostW !== width) {
      drawn.hostW = width;
      host.style.width = `${width}px`;
      host.style.setProperty("--minimap-w", `${width}px`);
    }
    if (fits !== shown) {
      shown = fits;
      shownCallback?.(fits);
      if (fits) delete host.dataset.off;
      else host.dataset.off = "";
    }
    // The stylesheet already takes the scrollbar away while the setting is on (see `data-minimap-bar`); where the strip is not
    // shown the scroller gets its scrollbar back, and the property is written only when it changes.
    const bar = fits && options.hideScrollbar ? "none" : options.hideScrollbar ? "auto" : "";
    if (bar !== barHidden) {
      barHidden = bar;
      if (bar) scroller.style.setProperty("scrollbar-width", bar);
      else scroller.style.removeProperty("scrollbar-width");
    }
    // BB shows the scrollbar only while scrolling (it sets its colour to transparent between); a colour set on the element wins over that.
    const keep = fits && !options.hideScrollbar && options.keepScrollbar;
    if (keep !== barKept) {
      barKept = keep;
      if (keep) scroller.style.setProperty("scrollbar-color", "color-mix(in oklab, var(--foreground) 40%, transparent) transparent");
      else scroller.style.removeProperty("scrollbar-color");
    }
    placeOverlay(parent, fits ? width + right : 0);
    if (!fits) {
      tip.hide();
      return;
    }

    // Where the strip sits: the scroller's own box, at the right edge, clear of the slider.
    // The track starts and ends below and above the scrollbar's arrow buttons, which are as tall as the bar is wide.
    const inset = options.hideScrollbar ? 0 : Math.max(BAR_INSET, scroller.offsetWidth - scroller.clientWidth);
    const height = Math.max(0, scroller.clientHeight - inset * 2);
    const top = scroller.offsetTop + inset;
    if (drawn.top !== top || drawn.right !== right || drawn.height !== height) {
      Object.assign(drawn, { top, right, height });
      host.style.top = `${top}px`;
      host.style.height = `${height}px`;
      host.style.right = `${right}px`;
    }

    const frameTop = frame.getBoundingClientRect().top;
    const mounted: Mounted[] = [];
    for (const row of mountedRows(items)) {
      const rect = row.getBoundingClientRect();
      if (rect.height < 1) continue;
      const id = row.dataset.timelineRowId!;
      const rank = rows?.rank.get(dataIdOf(id)) ?? null;
      const item = rank === null ? undefined : rows!.items[rank];
      const kind = item?.kind ?? kindOfDomId(id);
      const w = kind === "user" ? bubbleShare(row) : 1;
      mounted.push({ id, kind, rank, y: rect.top - frameTop, h: rect.height, w });
      // A folded row stands for several data rows, so only a row of its own is remembered.
      if (rank !== null && !id.includes(":work-summary:")) cache.set(id, { h: rect.height, w });
    }
    for (const [id, measure] of foldedHeights(rows?.items ?? [], mounted)) cache.set(id, measure);
    const aboveRows = leadOf(mounted);
    layout = inScrollerPixels(buildLayout({ items: rows?.items ?? [], mounted, cache, total: frame.offsetHeight, lead: aboveRows }));
    // BB has loaded older rows than the strip has read: ask for them, and stop once they are held.
    const need = aboveRows > LEAD_SLACK && !!rows?.hasOlder;
    if (need !== needed) {
      needed = need;
      needCallback?.(need);
    }
    stripH = height;
    draw(height);
    place();
    // A pass can change what is under a resting pointer.
    tip.refresh();
    if (debug) Object.assign(window, { __minimap: { layout, scale, passes: ++passes, rows: rows?.items.length ?? 0, hasOlder: rows?.hasOlder, lead } });
  };

  /** ---- drawing ---- */

  const inks = (): Record<Kind, string> => {
    if (colors) return colors;
    const out = {} as Record<Kind, string>;
    for (const kind of KINDS) out[kind] = probes[kind] ? getComputedStyle(probes[kind]!).color : "#888";
    return (colors = out);
  };

  const draw = (height: number) => {
    if (!canvas) return;
    scale = scaleFor(layout.total, height);
    const dpr = window.devicePixelRatio || 1;
    painter.draw(canvas, boxesOf(layout, scale, width, height, options.show, dpr), width, height, inks);
  };

  /** Puts the slider where the scroller is. The only thing that runs as the page scrolls. */
  const place = () => {
    if (!timeline || !view) return;
    const { scroller } = timeline;
    // The scroller's pixels are converted to the strip's own, which hold still while BB re-measures.
    const from = ownOf(layout, scroller.scrollTop) * scale;
    // The rows on screen are measured, so the viewport is as tall in the strip's pixels as in the scroller's.
    const h = Math.min(stripH, Math.max(10, scroller.clientHeight * scale));
    const y = Math.min(from, Math.max(0, stripH - h));
    view.style.height = `${h}px`;
    view.style.translate = `0 ${y}px`;
  };

  let frameId = 0;
  let idleTimer = 0;
  function onScroll() {
    if (frameId === 0) {
      frameId = requestAnimationFrame(() => {
        frameId = 0;
        place();
      });
    }
    window.clearTimeout(idleTimer);
    idleTimer = window.setTimeout(request, SCROLL_IDLE_MS);
  }

  /** What the note reads each frame, made again only when the options change. */
  const configOf = (): TipConfig => ({ context: options.hoverContext, lines: options.hoverLines, animate: options.hoverAnimate, slideMs: options.hoverSlideMs, soft: options.hoverBlur, delay: options.hoverDelay });
  let tipConfig = configOf();
  const tip = createTip({
    host: () => host,
    rows: () => rows,
    layout: () => layout,
    scale: () => scale,
    enabled: () => options.hoverPreview,
    config: () => tipConfig,
    shown: (kind) => options.show[kind],
    box: (index) => (options.show[layout.kinds[index]!] ? boxAt(layout, index, scale, width, window.devicePixelRatio || 1) : null),
    ink: (kind) => inks()[kind],
  });
  const steering = createSteering({
    timeline: () => timeline,
    host: () => host,
    view: () => view,
    layout: () => layout,
    scale: () => scale,
    request: () => request(),
    config: () => options,
  });

  /** ---- life ---- */

  // Nothing here polls. A rebuilt scroller is reported by the size observer; one the page has not drawn yet is looked for
  // again by `pass`; and a tab that was in the background is looked at once when it comes back.
  const look = () => {
    if (!inBackground()) request();
  };
  document.addEventListener("visibilitychange", look);
  request();

  return {
    onNeed(callback) {
      needCallback = callback;
    },
    onShown(callback) {
      shownCallback = callback;
    },
    setRows(next) {
      rows = next;
      request();
    },
    setOptions(next) {
      options = next;
      tipConfig = configOf();
      applyOptions();
      request(true);
    },
    dispose() {
      remember(threadId, { columnWidth, cache });
      disposed = true;
      steering.cancel();
      document.removeEventListener("visibilitychange", look);
      window.clearTimeout(passTimer);
      window.clearTimeout(idleTimer);
      cancelAnimationFrame(frameId);
      painter.stop();
      detach();
    },
  };
}
