// The scroll range, and a capped section: its own small window over its rows, with a thin scrollbar of ours so the
// rows keep the same width as the rest of the list.
import { memo, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { UNSEEN } from "./Items";
import { flowRange, flowSegments, stuckRows, subFlow, topOf, type Cap, type Flow } from "./flow";
import type { Item } from "./layout";
import { gapNav, rangeAt } from "./window";

/** Rows mounted past a capped box's edge: it is small, and several can be on screen. */
const CAP_OVERSCAN = 3;

export function useRange(scroller: HTMLElement | null, itemHeight: number, count: number, flow?: Flow, box?: number) {
  const [range, setRange] = useState({ from: 0, to: Math.min(count, box ? Math.ceil(box / itemHeight) + CAP_OVERSCAN : 40) });
  useLayoutEffect(() => {
    if (!scroller) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const overscan = box ? CAP_OVERSCAN : undefined;
      const next = flow ? flowRange(flow, scroller.scrollTop, scroller.clientHeight, overscan) : rangeAt(scroller.scrollTop, scroller.clientHeight, itemHeight, count, overscan);
      setRange((current) => (current.from === next.from && current.to === next.to ? current : next));
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(measure);
    };
    measure();
    scroller.addEventListener("scroll", onScroll, { passive: true });
    const observer = new ResizeObserver(onScroll);
    observer.observe(scroller);
    return () => {
      scroller.removeEventListener("scroll", onScroll);
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [scroller, itemHeight, count, flow, box]);
  return range;
}

export function CapThumb({ scroller, count, outer }: { scroller: HTMLElement | null; count: number; outer?: boolean }) {
  const thumb = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const bar = thumb.current;
    if (!scroller || !bar) return;
    let frame = 0;
    const paint = () => {
      frame = 0;
      const { clientHeight: view, scrollHeight: full, scrollTop: top } = scroller;
      const height = Math.max(18, (view * view) / Math.max(full, 1));
      bar.style.height = `${height}px`;
      bar.style.translate = `0 ${scroller.offsetTop * (outer ? 1 : 0) + (full > view ? (top / (full - view)) * (view - height) : 0)}px`;
      bar.toggleAttribute("data-idle", full <= view);
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(paint);
    };
    const onDown = (down: PointerEvent) => {
      down.preventDefault();
      down.stopPropagation();
      bar.setPointerCapture(down.pointerId);
      const startY = down.clientY;
      const startTop = scroller.scrollTop;
      const onMove = (move: PointerEvent) => {
        const travel = Math.max(1, scroller.clientHeight - bar.offsetHeight);
        scroller.scrollTop = startTop + (move.clientY - startY) * ((scroller.scrollHeight - scroller.clientHeight) / travel);
      };
      const onUp = () => {
        bar.removeEventListener("pointermove", onMove);
        bar.removeEventListener("pointerup", onUp);
        bar.removeEventListener("pointercancel", onUp);
      };
      bar.addEventListener("pointermove", onMove);
      bar.addEventListener("pointerup", onUp);
      bar.addEventListener("pointercancel", onUp);
    };
    paint();
    scroller.addEventListener("scroll", onScroll, { passive: true });
    bar.addEventListener("pointerdown", onDown);
    const observer = new ResizeObserver(onScroll);
    observer.observe(scroller);
    return () => {
      scroller.removeEventListener("scroll", onScroll);
      bar.removeEventListener("pointerdown", onDown);
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [scroller, count, outer]);
  return <div ref={thumb} className="threaded-capped-thumb" data-outer={outer || undefined} {...UNSEEN} />;
}

export const CappedRun = memo(function CappedRun(props: {
  cap: Cap;
  itemHeight: number;
  items: readonly Item[];
  kept: readonly number[];
  indexOf: ReadonlyMap<string, number>;
  subscribeActive: (listener: () => void) => () => void;
  getActive: () => string | null;
  /** Null in a card list: bb reads windowed-nav gaps across the whole page, so only the sidebar may have them. */
  projectOf: ((id: string) => string | undefined) | null;
  working: ((id: string) => boolean) | null;
  renderItem: (index: number, stickTop?: number) => ReactNode;
}) {
  const { cap, itemHeight, items, kept, indexOf, subscribeActive, getActive, projectOf, working, renderItem } = props;
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const flow = useMemo(() => subFlow(cap, itemHeight), [cap, itemHeight]);
  const { from, to } = useRange(scroller, itemHeight, flow.count, flow, cap.height);
  // The open thread stays mounted when it has scrolled out of this box, so a switch to it needs no window render.
  const activeOutside = useSyncExternalStore(subscribeActive, () => {
    const id = getActive();
    const index = id === null ? undefined : indexOf.get(id);
    if (index === undefined || index < cap.from || index >= cap.to) return -1;
    const inner = index - cap.from;
    return inner >= from && inner < to ? -1 : inner;
  });
  // Items rebuild when a thread starts or stops working, so this stays current.
  const stuck = useMemo(() => (working ? stuckRows(items, cap, working, itemHeight) : null), [items, cap, working, itemHeight]);
  const parts = useMemo(() => {
    const inner = kept.filter((index) => index >= cap.from && index < cap.to).map((index) => index - cap.from);
    if (activeOutside >= 0) inner.push(activeOutside);
    // Mounted from anywhere in the box, or there is nothing to hold at its top.
    if (stuck) for (const index of stuck.keys()) inner.push(index - cap.from);
    return flowSegments(flow, from, to, inner);
  }, [kept, cap, flow, from, to, activeOutside, stuck]);
  return (
    <div className="threaded-capped" data-threaded-cap={cap.from} style={{ height: cap.height }}>
      <div className="threaded-capped-scroll" ref={setScroller}>
        {parts.map((part) => {
          if (part.kind === "item") return renderItem(cap.from + part.index, stuck?.get(cap.from + part.index));
          if (part.kind === "gap") {
            return (
              <div
                key={`gap:${part.from}`}
                {...UNSEEN}
                className="threaded-gap"
                style={{ height: topOf(flow, part.to) - topOf(flow, part.from) }}
                data-sidebar-windowed-nav={projectOf ? gapNav(items, cap.from + part.from, cap.from + part.to, projectOf) : undefined}
              />
            );
          }
          const inner = cap.inner!.find((candidate) => candidate.from === cap.from + part.cap.from)!;
          return <CappedRun key={`cap:${items[inner.from - 1]?.key ?? inner.from}`} {...props} cap={inner} />;
        })}
      </div>
      <CapThumb scroller={scroller} count={topOf(flow, flow.count)} />
    </div>
  );
});
