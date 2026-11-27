// Dragging rows and project headers. One pointerdown listener on the list; everything else exists only during a
// drag. A ghost row shows where the item lands and how deep, and the rows below step aside, all by style without a
// React render. Past the list's side the drag is dropped, so bb's
// own split drag takes over outside the sidebar.
import { ghostOf, type Drop } from "./drop";
import type { Item } from "./layout";

export type DragHost = {
  items: () => readonly Item[];
  /** False until the saved state has arrived. */
  ready: () => boolean;
  itemHeight: () => number;
  /** `across` is how far right in the row the pointer is, 0 to 1. */
  resolve: (from: number, over: number, fraction: number, across: number) => Drop | null;
  commit: (drop: Drop) => void;
};

const START_DISTANCE = 5;
const EDGE = 36;
const MAX_SPEED = 14;

/** The ghost wears what is being moved: its own icon, in its colour, and its title's type. */
function dressGhost(ghost: HTMLElement, item: Element, label: HTMLElement) {
  const edge = getComputedStyle(item).getPropertyValue("--threaded-edge");
  if (edge) ghost.style.setProperty("--threaded-edge", edge);
  const kind = item.getAttribute("data-kind");
  if (kind) ghost.dataset.kind = kind;
  const title = item.querySelector(".threaded-label");
  if (title) {
    const look = getComputedStyle(title);
    label.style.fontFamily = look.fontFamily;
    label.style.fontSize = look.fontSize;
    label.style.fontWeight = look.fontWeight;
    label.style.fontStyle = look.fontStyle;
    label.style.textTransform = look.textTransform;
    label.style.fontVariantCaps = look.fontVariantCaps;
    label.style.color = look.color;
  }
  const icon = item.querySelector(".threaded-icon, .threaded-mono, .threaded-glyph");
  if (icon) {
    const copy = icon.cloneNode(true) as HTMLElement;
    copy.style.color = getComputedStyle(icon).color;
    ghost.append(copy);
  }
  // A project lands at the left of the list, so its icon keeps the place it has on its header.
  if (kind === "project") {
    const start = (icon ?? title)?.getBoundingClientRect().left;
    if (start !== undefined) ghost.style.paddingInlineStart = `${start - item.getBoundingClientRect().left}px`;
  }
}

export function attachDrag(list: HTMLElement, host: DragHost) {
  // By hit test, not arithmetic: a stuck header sits over the row that scrolled under it.
  const indexAt = (clientX: number, clientY: number) => {
    const element = document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>("[data-threaded-index]");
    if (element && list.contains(element)) {
      const rect = element.getBoundingClientRect();
      return { index: Number(element.dataset.threadedIndex), fraction: (clientY - rect.top) / rect.height, across: (clientX - rect.left) / rect.width, top: rect.top };
    }
    return { index: -1, fraction: 0, across: 0, top: 0 };
  };

  let cancelDrag = () => {};
  const onPointerDown = (down: PointerEvent) => {
    // A search shows part of each list, and an order written from that would lose the rest.
    if ("searching" in list.dataset) return;
    // Until the saved state has arrived, an order written now would replace the saved one with what is on screen.
    if (!host.ready()) return;
    const start = down.target as Element;
    if (down.button !== 0 || down.pointerType === "touch" || start.closest(".threaded-fold, .threaded-pill, .threaded-capped-thumb")) return;
    const carrier = start.closest<HTMLElement>("[data-threaded-id], .threaded-header[data-level=top]");
    if (!carrier) return;
    const from = indexAt(down.clientX, down.clientY).index;
    const kind = host.items()[from]?.kind;
    if (kind !== "row" && kind !== "stub" && kind !== "project") return;
    // The list can rebuild during a drag (a thread starts working), so the dragged item is found again by key.
    const key = host.items()[from].key;

    const title = carrier.querySelector(".threaded-label")?.textContent ?? "";
    let ghost: HTMLDivElement | null = null;
    let drop: Drop | null = null;
    let stepped: HTMLElement | null = null;
    let stepName = "";
    let parent: HTMLElement | null = null;
    let aimed: HTMLElement | null = null;
    /** The row under the pointer says whether a drop there would do anything: a green or a red dashed edge. */
    const setAimed = (element: HTMLElement | null, valid: boolean) => {
      const value = valid ? "ok" : "no";
      if (element === aimed && element?.dataset.dropTarget === value) return;
      if (aimed) delete aimed.dataset.dropTarget;
      aimed = element;
      if (element && element.getAttribute("data-drag-source") === null) element.dataset.dropTarget = value;
    };
    const source = () => list.querySelector<HTMLElement>(`[data-threaded-index="${host.items().findIndex((item) => item.key === key)}"]`);
    const setStep = (element: HTMLElement | null, name: string) => {
      if (element === stepped && name === stepName) return;
      if (stepped) delete stepped.dataset[stepName];
      stepped = element;
      stepName = name;
      if (element) element.dataset[name] = "";
    };
    const setParent = (element: HTMLElement | null) => {
      if (element === parent) return;
      if (parent) delete parent.dataset.dropParent;
      parent = element;
      if (element) element.dataset.dropParent = "";
    };
    const itemAt = (index: number) => list.querySelector<HTMLElement>(`[data-threaded-index="${index}"]`);
    // The ghost covers the gap the rows opened for it, so a pointer resting there keeps the drop it already has.
    const onGhost = () => {
      if (!ghost || !drop || drop.note || !("on" in ghost.dataset)) return false;
      const rect = ghost.getBoundingClientRect();
      return lastX >= rect.left && lastX <= rect.right && lastY >= rect.top && lastY < rect.bottom;
    };
    const showGhost = () => {
      if (!ghost) return;
      const at = host.items().findIndex((item) => item.key === key);
      const plan = drop && at >= 0 ? ghostOf(host.items(), at, drop) : null;
      const anchor = plan ? (itemAt(plan.anchor) ?? (drop ? itemAt(drop.index) : null)) : null;
      if (!plan || !anchor) {
        setStep(null, "");
        setParent(null);
        delete ghost.dataset.on;
        return;
      }
      const label = ghost.lastElementChild as HTMLElement;
      if (drop?.note) {
        // Nothing would move, so no row steps aside: the note sits on the row under the pointer.
        const over = itemAt(drop.index) ?? anchor;
        const box = over.getBoundingClientRect();
        setStep(null, "");
        setParent(null);
        label.textContent = drop.note;
        ghost.dataset.on = "";
        ghost.dataset.note = "";
        delete ghost.dataset.nested;
        ghost.style.setProperty("--threaded-ghost-depth", "1");
        ghost.style.setProperty("--threaded-ghost-top", `${box.top}px`);
        ghost.style.setProperty("--threaded-ghost-left", `${list.getBoundingClientRect().left}px`);
        ghost.style.setProperty("--threaded-ghost-width", `${list.clientWidth}px`);
        ghost.style.setProperty("--threaded-ghost-height", `${host.itemHeight()}px`);
        return;
      }
      label.textContent = title;
      delete ghost.dataset.note;
      setStep(anchor, plan.place === "before" ? "dropBefore" : "dropAfter");
      setParent(plan.parent === null ? null : itemAt(plan.parent));
      const height = host.itemHeight();
      const rect = anchor.getBoundingClientRect();
      const bounds = list.getBoundingClientRect();
      ghost.dataset.on = "";
      if (plan.depth > 1) ghost.dataset.nested = "";
      else delete ghost.dataset.nested;
      ghost.style.setProperty("--threaded-ghost-depth", String(plan.depth));
      ghost.style.setProperty("--threaded-ghost-top", `${plan.place === "before" ? rect.top - height : rect.bottom}px`);
      ghost.style.setProperty("--threaded-ghost-left", `${bounds.left}px`);
      ghost.style.setProperty("--threaded-ghost-width", `${list.clientWidth}px`);
      ghost.style.setProperty("--threaded-ghost-height", `${height}px`);
    };
    let lastY = down.clientY;
    let lastX = down.clientX;
    let frame = 0;

    const place = () => {
      const bounds = list.getBoundingClientRect();
      const outside = lastX < bounds.left || lastX > bounds.right;
      if (outside) drop = null;
      else if (!onGhost()) {
        const { index, fraction, across } = indexAt(lastX, Math.min(bounds.bottom - 1, Math.max(bounds.top, lastY)));
        const at = host.items().findIndex((item) => item.key === key);
        drop = at < 0 ? null : host.resolve(at, index, fraction, across);
        setAimed(index < 0 ? null : itemAt(index), Boolean(drop && drop.effects.length > 0));
      }
      if (outside) setAimed(null, false);
      showGhost();
    };

    const tick = () => {
      frame = 0;
      if (!ghost) return;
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
      if (!ghost) {
        if (Math.hypot(lastX - down.clientX, lastY - down.clientY) < START_DISTANCE) return;
        ghost = document.createElement("div");
        ghost.className = "threaded-drop-ghost";
        ghost.style.setProperty("--threaded-indent", getComputedStyle(list).getPropertyValue("--threaded-indent"));
        const label = document.createElement("span");
        label.textContent = title;
        dressGhost(ghost, source() ?? carrier, label);
        ghost.append(label);
        document.body.append(ghost);
        list.style.setProperty("--threaded-ghost-shift", `${host.itemHeight()}px`);
        list.dataset.dragging = "";
        source()?.setAttribute("data-drag-source", "");
        document.getSelection()?.removeAllRanges();
      }
      frame ||= requestAnimationFrame(tick);
    };

    const finish = (commit: boolean) => {
      cancelDrag = () => {};
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey, true);
      if (frame) cancelAnimationFrame(frame);
      if (!ghost) return;
      // Read before the rows close up: what lands is what the ghost showed.
      if (commit) place();
      setStep(null, "");
      setParent(null);
      setAimed(null, false);
      ghost.remove();
      list.querySelector("[data-drag-source]")?.removeAttribute("data-drag-source");
      list.style.removeProperty("--threaded-ghost-shift");
      delete list.dataset.dragging;
      // The click that ends a drag must not open the row under it.
      const swallow = (click: Event) => {
        click.preventDefault();
        click.stopPropagation();
      };
      window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", swallow, true), 0);
      if (commit && drop) host.commit(drop);
    };
    const onUp = () => finish(true);
    const onCancel = () => finish(false);
    cancelDrag = () => finish(false);
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !ghost) return;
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
    // A list that goes away mid-drag takes its ghost and listeners with it.
    cancelDrag();
    list.removeEventListener("pointerdown", onPointerDown);
    list.removeEventListener("dragstart", onDragStart);
  };
}
