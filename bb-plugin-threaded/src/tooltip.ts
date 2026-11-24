// Threaded's tooltip, in place of the browser's. Put `data-threaded-tip="text"` on any element; a line break in the
// text is kept. One node and one set of document listeners serve the whole plugin, so a row or button pays nothing.
import { useEffect } from "react";
import { tooltipPlace } from "./hoverInfo";

/** How long the pointer rests before the first tip. */
const WAIT = 280;
/** Moving to the next element within this long shows its tip at once. */
const WARM = 400;
const SELECTOR = "[data-threaded-tip]";
const NODE_ID = "threaded-tooltip";

let node: HTMLDivElement | null = null;
let anchor: Element | null = null;
let waiting: Element | null = null;
let timer = 0;
let closedAt = -Infinity;
let users = 0;

const tipOf = (target: EventTarget | null) => {
  const found = target instanceof Element ? target.closest(SELECTOR) : null;
  return found?.getAttribute("data-threaded-tip") ? found : null;
};

const stopWaiting = () => {
  clearTimeout(timer);
  waiting = null;
};

function close() {
  stopWaiting();
  if (!anchor) return;
  anchor.removeAttribute("aria-describedby");
  anchor = null;
  node?.remove();
  closedAt = performance.now();
}

function open(target: Element) {
  const text = target.getAttribute("data-threaded-tip");
  if (!text || !target.isConnected) return close();
  stopWaiting();
  anchor?.removeAttribute("aria-describedby");
  anchor = target;
  node ??= Object.assign(document.createElement("div"), { id: NODE_ID, className: "threaded-tooltip", role: "tooltip" });
  node.textContent = text;
  if (!node.isConnected) document.body.append(node);
  target.setAttribute("aria-describedby", NODE_ID);
  const place = tooltipPlace(target.getBoundingClientRect(), node.offsetWidth, node.offsetHeight, innerWidth);
  node.style.left = `${place.left}px`;
  node.style.top = `${place.top}px`;
  node.style.setProperty("--threaded-tooltip-arrow", `${place.arrow}px`);
  node.dataset.side = place.side;
}

function want(target: Element) {
  if (anchor === target || waiting === target) return;
  if (anchor || performance.now() - closedAt < WARM) return open(target);
  stopWaiting();
  waiting = target;
  timer = window.setTimeout(() => open(target), WAIT);
}

const onOver = (event: PointerEvent) => {
  if (event.pointerType === "touch" || event.buttons) return;
  const target = tipOf(event.target);
  if (target) want(target);
  else close();
};
const onFocus = (event: FocusEvent) => {
  const target = tipOf(event.target);
  if (target && (event.target as Element).matches(":focus-visible")) want(target);
};
const onKey = (event: KeyboardEvent) => {
  if (event.key === "Escape") close();
};

function attach() {
  if (users++ > 0) return;
  document.addEventListener("pointerover", onOver, { passive: true });
  document.addEventListener("pointerdown", close, { capture: true, passive: true });
  document.addEventListener("scroll", close, { capture: true, passive: true });
  document.addEventListener("focusin", onFocus);
  document.addEventListener("focusout", close);
  document.addEventListener("keydown", onKey);
}

function detach() {
  if (--users > 0) return;
  close();
  document.removeEventListener("pointerover", onOver);
  document.removeEventListener("pointerdown", close, { capture: true });
  document.removeEventListener("scroll", close, { capture: true });
  document.removeEventListener("focusin", onFocus);
  document.removeEventListener("focusout", close);
  document.removeEventListener("keydown", onKey);
}

/** Keeps tooltips working while the calling surface is on the page. */
export function useTooltips() {
  useEffect(() => {
    attach();
    return detach;
  }, []);
}
