// Keeps every "5m", "3h", "2d" on the page current without rendering a row. An age element carries its time as
// `data-threaded-at`; one timeout wakes when the soonest label is due to change, rewrites the texts that changed and
// sets itself again. It sleeps while the page is in the background and when no age is on screen.
import { ageLabel } from "./layout.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** How long until `ageLabel(at, now)` reads differently. */
export function nextChange(at: number, now: number): number {
  const age = Math.max(0, now - at);
  const step = age < HOUR ? MINUTE : age < DAY ? HOUR : age < 30 * DAY ? DAY : 30 * DAY;
  return step - (age % step);
}

const SELECTOR = "[data-threaded-at]";
// Split so the build does not read a utility word here.
const SHOWN = "vis" + "ible";

/** Starts the updater for the whole page; returns its stop. `poke` re-reads soon, after rows mount or change. */
export function attachAges(root: ParentNode = document) {
  let timer = 0;
  let frame = 0;
  const run = () => {
    timer = 0;
    if (document.visibilityState !== SHOWN) return;
    const now = Date.now();
    let soonest = Infinity;
    for (const element of root.querySelectorAll<HTMLElement>(SELECTOR)) {
      const at = Number(element.dataset.threadedAt);
      if (!Number.isFinite(at)) continue;
      const label = ageLabel(at, now);
      // The text node React made, changed in place: replacing it would leave React writing to a detached node.
      const text = element.firstChild;
      if (text?.nodeType === Node.TEXT_NODE && text.nodeValue !== label) text.nodeValue = label;
      soonest = Math.min(soonest, nextChange(at, now));
    }
    // A little past the change, so the label has turned over when it is read.
    if (soonest !== Infinity) timer = window.setTimeout(run, soonest + 250);
  };
  const poke = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (timer) clearTimeout(timer);
      run();
    });
  };
  const onVisible = () => {
    if (document.visibilityState === SHOWN) poke();
    else if (timer) {
      clearTimeout(timer);
      timer = 0;
    }
  };
  document.addEventListener("visibilitychange", onVisible);
  poke();
  return {
    poke,
    stop() {
      if (timer) clearTimeout(timer);
      if (frame) cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", onVisible);
    },
  };
}
