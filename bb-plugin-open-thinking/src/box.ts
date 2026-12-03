import { away, lineToggleBefore, timelineTail } from "./dom.ts";
import { follow } from "./follow.ts";
import { lookVars, type Look } from "./look.ts";
import { timingParts, type Thought } from "./model.ts";
import { createStream, type Stream } from "./stream.ts";

/** The class names; the stylesheet is `src/styles.css`. */
const HOST = "open-thinking-box";
const CLIP = "open-thinking-box-clip";
const HEAD = "open-thinking-box-head";
const ICON = "open-thinking-box-icon";
const TIME = "open-thinking-box-time";
const TEXT = "open-thinking-box-text";
/** The space between BB's "Working..." text and the status line, in px. */
const HEAD_GAP = 12;

/** BB's own thinking icon (`AiBrain01`), copied from its markup: the box is a plain element, so it cannot render the component. */
const BRAIN =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"><path d="M7 4.5C5.34315 4.5 4 5.84315 4 7.5C4 8.06866 4.15822 8.60037 4.43304 9.0535C3.04727 9.31855 2 10.537 2 12C2 13.463 3.04727 14.6814 4.43304 14.9465M7 4.5C7 3.11929 8.11929 2 9.5 2C10.8807 2 12 3.11929 12 4.5V19.5C12 20.8807 10.8807 22 9.5 22C8.11929 22 7 20.8807 7 19.5C5.34315 19.5 4 18.1569 4 16.5C4 15.9313 4.15822 15.3996 4.43304 14.9465M7 4.5C7 5.31791 7.39278 6.04408 8 6.50018M4.43304 14.9465C4.78948 14.3588 5.34207 13.9032 6 13.6707" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"/><path d="M17 19.4999C18.6569 19.4999 20 18.1567 20 16.4999C20 15.9312 19.8418 15.3995 19.567 14.9464C20.9527 14.6813 22 13.4629 22 11.9999C22 10.5369 20.9527 9.31843 19.567 9.05338M17 19.4999C17 20.8806 15.8807 21.9999 14.5 21.9999C13.1193 21.9999 12 20.8806 12 19.4999L12 4.49988C12 3.11917 13.1193 1.99988 14.5 1.99988C15.8807 1.99988 17 3.11917 17 4.49988C18.6569 4.49988 20 5.84302 20 7.49988C20 8.06854 19.8418 8.60024 19.567 9.05338M17 19.4999C17 18.682 16.6072 17.9558 16 17.4997M19.567 9.05338C19.2105 9.64109 18.6579 10.0966 18 10.3292" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"/></svg>';

/** A down chevron (BB's own look: a plain stroke), turned to point right while the box is collapsed. */
const CHEVRON =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"><path d="M6 9l6 6 6-6" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"/></svg>';
const TOGGLE = "open-thinking-box-toggle";
/** Set on BB's own live-line toggle while a box sits under it; the stylesheet and the click guard read it. */
const LOCKED = "data-open-thinking-locked";
/** Where the reader's choice to fold the box up is kept: this browser, across reloads and threads. */
const COLLAPSED_KEY = "open-thinking:collapsed";
/** How long the box takes to fold away; the stylesheet's transitions are as long. */
const LEAVE_MS = 300;

const readCollapsed = (): boolean => {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
};
const writeCollapsed = (value: boolean) => {
  try {
    if (value) localStorage.setItem(COLLAPSED_KEY, "1");
    else localStorage.removeItem(COLLAPSED_KEY);
  } catch {
    // A browser with storage switched off simply forgets the choice.
  }
};

/** The timing line is redrawn this often while the box is on screen. */
const TICK_MS = 1000;

/** What the box reads while it runs; the overlay changes these in place when a setting changes. */
export interface Live {
  animateText: boolean;
  look: Look;
}

export interface Box {
  /** The box's element, while it is on the page. */
  readonly host: HTMLElement;
  /** Shows `thought` at the bottom of the timeline, under BB's "Working..." line. A different `key` starts at the thought's end. */
  show(thought: Thought): void;
  /** Takes the box off the page, folding it away first. */
  hide(): void;
  /** Paints the current look (size, font, colour, height) onto the box. */
  restyle(): void;
  dispose(): void;
}

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * One thinking box for one timeline. It is a plain element appended to the timeline's last wrapper, not part of
 * BB's tree, so BB never reconciles it; it is moved back to the end whenever BB has put something after it, so it
 * is always directly under BB's "Working..." line, on a short new chat too.
 *
 * Its height is animated: the clip's height follows the inner element's natural height (a `ResizeObserver`), and
 * the stylesheet transitions it. The timing line ticks once a second while the box is shown and the tab is in
 * view. The text scrolls itself to the end as it grows (`follow`) until the reader scrolls up in it, and its new
 * words fade in (`createStream`) when `live.animateText` says so. The look is a few custom properties on the box.
 */
export function createBox(scroller: Element, live: Live): Box {
  const host = document.createElement("div");
  host.className = HOST;
  const clip = document.createElement("div");
  clip.className = CLIP;
  clip.style.height = "0px";
  const inner = document.createElement("div");
  const head = document.createElement("div");
  head.className = HEAD;
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = TOGGLE;
  toggle.innerHTML = CHEVRON;
  const icon = document.createElement("span");
  icon.className = ICON;
  icon.setAttribute("role", "presentation");
  icon.innerHTML = BRAIN;
  const time = document.createElement("span");
  time.className = TIME;
  // "for <b>5s</b> — 40s ago": the lead-in, the bold span, the age.
  const lead = document.createTextNode("");
  const span = document.createElement("b");
  const age = document.createTextNode("");
  time.append(lead, span, age);
  head.append(toggle, icon, time);
  const text = document.createElement("div");
  text.className = TEXT;
  inner.append(text);
  clip.append(inner);
  // The status line is outside the clip: it sits on BB's "Working..." row above the box, at the right.
  host.append(head, clip);

  let current: Thought | null = null;
  let shownKey: string | null = null;
  let stream: Stream | null = null;
  let stop: (() => void) | null = null;
  let tick = 0;
  let leaving = false;
  let leaveTimer = 0;
  let collapsed = readCollapsed();

  /** The height the clip should have: the text's natural height, or nothing while the reader has collapsed the box. */
  const wanted = () => (collapsed ? 0 : inner.offsetHeight);
  const paintToggle = () => {
    host.toggleAttribute("data-collapsed", collapsed);
    toggle.setAttribute("aria-expanded", String(!collapsed));
    const label = collapsed ? "Expand thinking" : "Collapse thinking";
    toggle.setAttribute("aria-label", label);
    toggle.title = label;
  };
  paintToggle();
  toggle.addEventListener("click", () => {
    collapsed = !collapsed;
    writeCollapsed(collapsed);
    paintToggle();
    clip.style.height = `${wanted()}px`;
    if (!collapsed) text.scrollTop = text.scrollHeight;
  });

  /** The text has more than its box shows: its scrollbar (always there, so nothing jumps) turns visible. */
  const markScrolls = () => {
    text.toggleAttribute("data-scrolls", text.scrollHeight > text.clientHeight + 1);
  };
  /** Marks BB's live-line toggle just before the box as not clickable (the box already shows what it would open); the mark is dropped when the box leaves. */
  let locked: HTMLElement | null = null;
  const lock = (line: HTMLElement | null) => {
    if (line === locked) return;
    locked?.removeAttribute(LOCKED);
    locked = line;
    locked?.setAttribute(LOCKED, "");
  };
  /**
   * Puts the status line on the row of BB's line above the box ("Working..." or the live "Thinking…" line), starting
   * just after that line's text: its top is set so its middle is level with the text, its left so it starts a gap
   * after the text's end. The text is found as the deepest first child of the element just before the box, so no
   * class name of BB's is needed. Nothing is set when there is no such text.
   */
  const align = () => {
    watchBefore();
    lock(host.isConnected ? lineToggleBefore(host) : null);
    let row: Element | null = host.previousElementSibling;
    while (row?.firstElementChild) row = row.firstElementChild;
    const rect = row?.getBoundingClientRect();
    if (!rect || rect.height === 0 || !host.isConnected) {
      host.style.removeProperty("--open-thinking-head-top");
      host.style.removeProperty("--open-thinking-head-left");
      return;
    }
    const at = host.getBoundingClientRect();
    host.style.setProperty("--open-thinking-head-top", `${Math.round(rect.top + rect.height / 2 - at.top - head.offsetHeight / 2)}px`);
    host.style.setProperty("--open-thinking-head-left", `${Math.round(rect.right - at.left + HEAD_GAP)}px`);
  };
  /**
   * Every size change that moves the box or the line above it runs `align`, frame by frame while it lasts: the text
   * growing, the clip's own height animation, and BB's line above the box changing height as it comes or goes. Without
   * these the status line stayed where it had been a moment before until the next tick.
   */
  let watched: Element | null = null;
  const heights = new ResizeObserver(() => {
    if (!leaving) clip.style.height = `${wanted()}px`;
    markScrolls();
    align();
  });
  const watchBefore = () => {
    const before = host.isConnected ? host.previousElementSibling : null;
    if (before === watched) return;
    if (watched) heights.unobserve(watched);
    watched = before;
    if (watched) heights.observe(watched);
  };
  heights.observe(inner);
  heights.observe(text);
  heights.observe(clip);

  const draw = () => {
    const parts = current ? timingParts(current, Date.now()) : null;
    const leadText = parts ? "for " : "";
    const spanText = parts?.span ?? "";
    const ageText = parts?.ago ? ` \u2014 ${parts.ago}` : "";
    if (lead.data !== leadText) lead.data = leadText;
    if (span.textContent !== spanText) span.textContent = spanText;
    if (age.data !== ageText) age.data = ageText;
    align();
  };
  const restyle = () => {
    for (const [name, value] of Object.entries(lookVars(live.look))) {
      if (value === null) host.style.removeProperty(name);
      else host.style.setProperty(name, value);
    }
  };
  restyle();
  const startTick = () => {
    if (tick || away() || !host.isConnected) return;
    tick = window.setInterval(draw, TICK_MS);
  };
  const stopTick = () => {
    window.clearInterval(tick);
    tick = 0;
  };
  const onVisibility = () => {
    if (away()) return stopTick();
    draw();
    if (current && !leaving) startTick();
  };
  document.addEventListener("visibilitychange", onVisibility);

  const remove = () => {
    stopTick();
    stop?.();
    stop = null;
    stream = null;
    shownKey = null;
    current = null;
    leaving = false;
    lock(null);
    window.clearTimeout(leaveTimer);
    host.removeAttribute("data-leaving");
    host.remove();
    clip.style.height = "0px";
  };

  return {
    host,
    show(thought) {
      const tail = timelineTail(scroller);
      if (!tail) return remove();
      // The same thought, in place, and not folding away: nothing to do (the tick and the observers keep the rest right).
      if (thought === current && !leaving && tail.lastElementChild === host) return align();
      // Shown again while folding away (a turn that follows at once): the fold-away must not still remove it.
      window.clearTimeout(leaveTimer);
      leaving = false;
      current = thought;
      if (tail.lastElementChild !== host) {
        // Moving a node in the page resets the scroll position inside it.
        const was = text.scrollTop;
        const fresh = !host.isConnected;
        tail.append(host);
        text.scrollTop = was;
        // A box that has just come onto the page starts from nothing: the height is read once at zero, so that the
        // change to its real height below is animated and not a jump.
        if (fresh) void clip.offsetHeight;
      }
      host.removeAttribute("data-leaving");
      if (thought.key !== shownKey) {
        // A new thought: its text from the start, followed to its end.
        stop?.();
        shownKey = thought.key;
        text.textContent = "";
        stream = createStream(text);
        stream.set(thought.text, false);
        stop = follow(text);
      } else {
        stream?.set(thought.text, live.animateText && !away() && !reduced());
      }
      markScrolls();
      draw();
      startTick();
      clip.style.height = `${wanted()}px`;
    },
    hide() {
      if (!host.isConnected || leaving) return;
      stopTick();
      if (away() || reduced()) return remove();
      // Fold the text away and fade the box out; then take it off the page after the same time the stylesheet gives it.
      leaving = true;
      host.setAttribute("data-leaving", "");
      clip.style.height = "0px";
      leaveTimer = window.setTimeout(remove, LEAVE_MS);
    },
    restyle,
    dispose() {
      document.removeEventListener("visibilitychange", onVisibility);
      heights.disconnect();
      remove();
    },
  };
}
