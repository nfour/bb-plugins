// The full message beside a hover card's timeline. One for the page, outside the cards, so a card changing cannot strand it.
// It listens only while a card is open, and resting on a message renders nothing but this.
import { Suspense, useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Markdown, useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { tipPlace } from "./hoverInfo";

const OPEN_DELAY = 280;
const SWITCH_DELAY = 110;
const CLOSE_DELAY = 150;
const TIP_WIDTH = 540;
const MAX_KEPT = 40;

type Tip = { threadId: string; seq: number; top: number; preview: string; card: HTMLElement };

// A sent message never changes, so its text is kept by its place in the thread.
const fullTexts = new Map<string, string>();

export function MessageTipHost({ active, hold, release }: { active: boolean; hold: () => void; release: () => void }) {
  const rpc = useRpc<typeof rpcContract>();
  const [tip, setTip] = useState<Tip | null>(null);
  const [, repaint] = useReducer((count: number) => count + 1, 0);
  const node = useRef<HTMLDivElement>(null);
  const shown = useRef<Tip | null>(null);
  shown.current = tip;

  useEffect(() => {
    if (!active) {
      setTip(null);
      return;
    }
    let openTimer = 0;
    let closeTimer = 0;
    let pending: Element | null = null;
    let holding = false;
    const stopOpening = () => {
      if (openTimer) clearTimeout(openTimer);
      openTimer = 0;
      pending = null;
    };
    const stopClosing = () => {
      if (closeTimer) clearTimeout(closeTimer);
      closeTimer = 0;
    };
    const letGo = () => {
      if (holding) release();
      holding = false;
    };
    const closeNow = () => {
      stopOpening();
      stopClosing();
      letGo();
      setTip(null);
    };
    // Not restarted by further moves, so a pointer still travelling cannot hold the tip open.
    const closeSoon = () => {
      if (!closeTimer && shown.current) closeTimer = window.setTimeout(closeNow, CLOSE_DELAY);
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const current = shown.current;
      if (current && !current.card.isConnected) return closeNow();
      const target = event.target as Element;
      if (node.current?.contains(target)) {
        stopOpening();
        stopClosing();
        // The tip is not inside the card on the page, so the card is told the pointer is still with it.
        if (current && !holding && !current.card.hasAttribute("data-pinned")) {
          holding = true;
          hold();
        }
        return;
      }
      if (current?.card.contains(target)) holding = false;
      else letGo();
      const row = target.closest?.<HTMLElement>("[data-message-seq]") ?? null;
      if (!row) {
        stopOpening();
        return closeSoon();
      }
      const threadId = row.dataset.messageThread;
      const seq = Number(row.dataset.messageSeq);
      const card = row.closest<HTMLElement>(".threaded-hover");
      if (!threadId || !card) return;
      if (current?.threadId === threadId && current.seq === seq) {
        stopOpening();
        return stopClosing();
      }
      if (row === pending) return;
      stopOpening();
      pending = row;
      openTimer = window.setTimeout(() => {
        openTimer = 0;
        pending = null;
        if (!row.isConnected) return;
        stopClosing();
        setTip({ threadId, seq, top: row.getBoundingClientRect().top, preview: row.querySelector("span")?.textContent ?? "", card });
      }, current ? SWITCH_DELAY : OPEN_DELAY);
    };
    const onScroll = (event: Event) => {
      if ((event.target as Element).classList?.contains("threaded-hover-messages")) closeNow();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeNow();
    };
    document.addEventListener("pointermove", onMove, { passive: true, capture: true });
    document.addEventListener("scroll", onScroll, { passive: true, capture: true });
    document.addEventListener("keydown", onKey, true);
    return () => {
      stopOpening();
      stopClosing();
      letGo();
      document.removeEventListener("pointermove", onMove, { capture: true });
      document.removeEventListener("scroll", onScroll, { capture: true });
      document.removeEventListener("keydown", onKey, true);
    };
  }, [active, hold, release]);

  const threadId = tip?.threadId ?? null;
  const seq = tip?.seq ?? null;
  const key = `${threadId}:${seq}`;
  useEffect(() => {
    if (threadId === null || seq === null || fullTexts.has(key)) return;
    let live = true;
    rpc.call("thread_message", { id: threadId, seq }).then(
      (text) => {
        if (text === null) return;
        if (fullTexts.size >= MAX_KEPT) fullTexts.delete(fullTexts.keys().next().value as string);
        fullTexts.set(key, text);
        if (live) repaint();
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [rpc, threadId, seq, key]);

  // Measured whenever its content settles: code blocks and images can get taller after the first paint.
  useLayoutEffect(() => {
    const element = node.current;
    if (!tip || !element) return;
    const place = () => {
      const beside = tip.card.getBoundingClientRect();
      const width = tipPlace(beside, tip.top, TIP_WIDTH, 0, innerWidth, innerHeight).width;
      element.style.width = `${width}px`;
      const spot = tipPlace(beside, tip.top, TIP_WIDTH, element.offsetHeight, innerWidth, innerHeight);
      element.style.left = `${spot.left}px`;
      element.style.top = `${spot.top}px`;
      element.dataset.side = spot.side;
      element.dataset.ready = "";
    };
    place();
    const watcher = new ResizeObserver(place);
    watcher.observe(element);
    return () => watcher.disconnect();
  }, [tip]);

  if (!tip) return null;
  const text = fullTexts.get(key) ?? tip.preview;
  return createPortal(
    // Marked as a timeline row so Reply Style draws this message as it does in the thread. The id starts with no thread's id.
    <div ref={node} className="threaded-message-tip" role="tooltip" data-timeline-row-id="threaded-tip:0">
      {/* Its own boundary: BB's renderer may load late, and that wait must stop here rather than reach the list. */}
      <Suspense fallback={<p>{tip.preview}</p>}>
        <Markdown content={text} />
      </Suspense>
    </div>,
    document.body,
  );
}
