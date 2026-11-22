// Dragging rows and project headers. One pointerdown listener on the list; everything else exists only during a
// drag, and the marker moves by style without a React render. Past the list's side the drag is dropped, so bb's
// own split drag takes over outside the sidebar.
import type { Drop } from "./drop";
import type { Item } from "./layout";

export type DragHost = {
  items: () => readonly Item[];
  itemHeight: () => number;
  resolve: (from: number, over: number, fraction: number) => Drop | null;
  commit: (drop: Drop) => void;
};

const START_DISTANCE = 5;
const EDGE = 36;
const MAX_SPEED = 14;

export function attachDrag(list: HTMLElement, host: DragHost) {
  // By hit test, not arithmetic: a stuck header sits over the row that scrolled under it.
  const indexAt = (clientX: number, clientY: number) => {
    const element = document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>("[data-threaded-index]");
    if (element && list.contains(element)) {
      const rect = element.getBoundingClientRect();
      return { index: Number(element.dataset.threadedIndex), fraction: (clientY - rect.top) / rect.height, top: rect.top };
    }
    const height = host.itemHeight();
    const offset = clientY - list.getBoundingClientRect().top + list.scrollTop;
    const index = Math.floor(offset / height);
    return { index, fraction: (offset % height) / height, top: list.getBoundingClientRect().top + index * height - list.scrollTop };
  };

  const onPointerDown = (down: PointerEvent) => {
    // A search shows part of each list, and an order written from that would lose the rest.
    if ("searching" in list.dataset) return;
    const start = down.target as Element;
    if (down.button !== 0 || down.pointerType === "touch" || start.closest(".threaded-fold, .threaded-pill, .threaded-capped-thumb")) return;
    const carrier = start.closest<HTMLElement>("[data-threaded-id], .threaded-header[data-level=top]");
    if (!carrier) return;
    const from = indexAt(down.clientX, down.clientY).index;
    const kind = host.items()[from]?.kind;
    if (kind !== "row" && kind !== "stub" && kind !== "project") return;

    let marker: HTMLDivElement | null = null;
    let drop: Drop | null = null;
    let lastY = down.clientY;
    let lastX = down.clientX;
    let frame = 0;

    const place = () => {
      const bounds = list.getBoundingClientRect();
      const outside = lastX < bounds.left || lastX > bounds.right;
      let itemTop = 0;
      if (outside) drop = null;
      else {
        const { index, fraction, top } = indexAt(lastX, Math.min(bounds.bottom - 1, Math.max(bounds.top, lastY)));
        itemTop = top;
        drop = host.resolve(from, index, fraction);
      }
      if (!marker) return;
      marker.dataset.edge = drop?.edge ?? "";
      if (!drop) return;
      const height = host.itemHeight();
      const top = itemTop + (drop.edge === "after" ? height : 0);
      marker.style.setProperty("--threaded-marker-left", `${bounds.left}px`);
      marker.style.setProperty("--threaded-marker-width", `${list.clientWidth}px`);
      marker.style.setProperty("--threaded-marker-top", `${top}px`);
      marker.style.setProperty("--threaded-marker-height", drop.edge === "on" ? `${height}px` : "0px");
    };

    const tick = () => {
      frame = 0;
      if (!marker) return;
      const bounds = list.getBoundingClientRect();
      const toEdge = lastY < bounds.top + EDGE ? lastY - bounds.top - EDGE : lastY > bounds.bottom - EDGE ? lastY - bounds.bottom + EDGE : 0;
      const inner = document.elementFromPoint(lastX, lastY)?.closest<HTMLElement>(".threaded-capped-scroll");
      if (inner) {
        const box = inner.getBoundingClientRect();
        const reach = Math.min(EDGE, box.height / 4);
        const toInner = lastY < box.top + reach ? lastY - box.top - reach : lastY > box.bottom - reach ? lastY - box.bottom + reach : 0;
        if (toInner !== 0) {
          inner.scrollTop += Math.max(-MAX_SPEED, Math.min(MAX_SPEED, toInner / 3));
          frame = requestAnimationFrame(tick);
        }
      }
      if (toEdge !== 0) {
        list.scrollTop += Math.max(-MAX_SPEED, Math.min(MAX_SPEED, toEdge / 3));
        frame ||= requestAnimationFrame(tick);
      }
      place();
    };

    const onMove = (move: PointerEvent) => {
      lastX = move.clientX;
      lastY = move.clientY;
      if (!marker) {
        if (Math.hypot(lastX - down.clientX, lastY - down.clientY) < START_DISTANCE) return;
        marker = document.createElement("div");
        marker.className = "threaded-marker";
        document.body.append(marker);
        list.dataset.dragging = "";
        document.getSelection()?.removeAllRanges();
      }
      frame ||= requestAnimationFrame(tick);
    };

    const finish = (commit: boolean) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey, true);
      if (frame) cancelAnimationFrame(frame);
      if (!marker) return;
      marker.remove();
      delete list.dataset.dragging;
      // The click that ends a drag must not open the row under it.
      const swallow = (click: Event) => {
        click.preventDefault();
        click.stopPropagation();
      };
      window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", swallow, true), 0);
      if (commit) {
        place();
        if (drop) host.commit(drop);
      }
    };
    const onUp = () => finish(true);
    const onCancel = () => finish(false);
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !marker) return;
      event.stopPropagation();
      finish(false);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey, true);
  };

  // A link would start the browser's own drag and take the pointer events away.
  const onDragStart = (event: DragEvent) => event.preventDefault();
  list.addEventListener("pointerdown", onPointerDown);
  list.addEventListener("dragstart", onDragStart);
  return () => {
    list.removeEventListener("pointerdown", onPointerDown);
    list.removeEventListener("dragstart", onDragStart);
  };
}
