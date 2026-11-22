// Hover cards kept on screen: which are open, their title bar and its drag. They are saved, so a reload brings them back.
// A drag writes the card's position straight to its style, so moving one renders nothing.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { experimental_Icon as Icon, useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { clampPin, PIN_BAR, pinPlace } from "./hoverInfo";
import { samePins } from "./saved";
import { MAX_PINS, type PinnedSpot } from "./shared";

export type Pinned = PinnedSpot;

let pins: readonly Pinned[] = [];
const listeners = new Set<() => void>();
const publish = (next: readonly Pinned[]) => {
  pins = next;
  listeners.forEach((listener) => listener());
};
export const getPins = () => pins;
export const subscribePins = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const isPinnedKey = (key: string) => pins.some((pin) => pin.key === key);

let writer: (next: PinnedSpot[]) => void = () => {};
let movingKey: string | null = null;
/** Where changes are saved. Returns how to stop. */
export function setPinWriter(write: (next: PinnedSpot[]) => void) {
  writer = write;
  return () => {
    if (writer === write) writer = () => {};
  };
}
const save = () => writer(pins.map(({ key, x, y }) => ({ key, x, y })));

/** Takes what is saved. A card being dragged keeps its place under the pointer. */
export function syncPins(saved: readonly PinnedSpot[]) {
  if (samePins(saved, pins)) return;
  publish(
    saved.map((item) => {
      const mine = pins.find((pin) => pin.key === item.key);
      if (!mine) return { ...item };
      if (item.key !== movingKey) {
        mine.x = item.x;
        mine.y = item.y;
      }
      return mine;
    }),
  );
}

export function removePin(key: string) {
  publish(pins.filter((pin) => pin.key !== key));
  save();
}

/** Keeps the open card where it is, its new title bar just above it. */
export function addPin(key: string, card: HTMLElement) {
  if (isPinnedKey(key)) return;
  const rect = card.getBoundingClientRect();
  const { x, y } = clampPin(rect.left, rect.top - PIN_BAR, rect.width, innerWidth, innerHeight);
  publish([...pins, { key, x, y }].slice(-MAX_PINS));
  save();
}

export const pinStyle = (pin: Pinned): CSSProperties => pinPlace(pin.x, pin.y);

/**
 * Kept cards share one layer, so their order among themselves needs no room in bb's z-index scale.
 * Moving a card in the page would reset its scroll and focus, so only its z-index changes.
 */
export function pinLayer() {
  let layer = document.querySelector<HTMLElement>(".threaded-pin-layer");
  if (!layer) {
    layer = document.createElement("div");
    layer.className = "threaded-pin-layer";
    document.body.append(layer);
  }
  return layer;
}

/** Drops the layer once nothing is in it. */
export function clearPinLayer() {
  const layer = document.querySelector(".threaded-pin-layer");
  if (layer && layer.childElementCount === 0) layer.remove();
}

/** `pins` runs from the back card to the front one. */
function paintPins() {
  const rank = new Map(pins.map((pin, index) => [pin.key, index + 1]));
  document.querySelectorAll<HTMLElement>(".threaded-pin-bar[data-pin-key]").forEach((bar) => {
    const card = bar.closest<HTMLElement>(".threaded-hover");
    if (card) card.style.zIndex = String(rank.get(bar.dataset.pinKey ?? "") ?? 1);
  });
}

/** The card last pressed, dragged or focused goes in front, and stays there after a reload. */
export function raisePin(event: { currentTarget: HTMLElement }) {
  const key = event.currentTarget.querySelector<HTMLElement>(".threaded-pin-bar")?.dataset.pinKey;
  const item = pins.find((pin) => pin.key === key);
  if (!item || pins[pins.length - 1] === item) return;
  pins = [...pins.filter((pin) => pin !== item), item];
  paintPins();
  save();
}

const TACK = (
  <svg viewBox="0 0 16 16" role="presentation" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9.6 2.2l4.2 4.2-1.3.5-2.4 2.4-.3 2.7-1 1-5.8-5.8 1-1 2.7-.3 2.4-2.4zM5.6 10.4l-3.2 3.2" />
  </svg>
);

/** Top right of a hover card: turns it into an overlay. */
export function PinButton({ onPin }: { onPin: (card: HTMLElement) => void }) {
  return (
    <button
      type="button"
      className="threaded-hover-keep"
      title="Keep on top"
      aria-label="Keep this card on top"
      onClick={(event) => {
        const card = event.currentTarget.closest<HTMLElement>(".threaded-hover");
        if (card) onPin(card);
      }}
    >
      {TACK}
    </button>
  );
}

export function PinBar({ pin, title }: { pin: Pinned; title: string }) {
  const drag = useRef<{ dx: number; dy: number; width: number; card: HTMLElement } | null>(null);
  const place = (x: number, y: number) => {
    const held = drag.current;
    if (!held) return;
    const next = clampPin(x - held.dx, y - held.dy, held.width, innerWidth, innerHeight);
    pin.x = next.x;
    pin.y = next.y;
    Object.assign(held.card.style, pinPlace(next.x, next.y));
  };
  const nudge = (event: KeyboardEvent<HTMLDivElement>) => {
    const steps: Record<string, [number, number]> = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] };
    const step = steps[event.key];
    const card = event.currentTarget.closest<HTMLElement>(".threaded-hover");
    if (!step || !card) return;
    event.preventDefault();
    const next = clampPin(pin.x + step[0], pin.y + step[1], card.offsetWidth, innerWidth, innerHeight);
    pin.x = next.x;
    pin.y = next.y;
    Object.assign(card.style, pinPlace(next.x, next.y));
    save();
  };
  const endDrag = () => {
    if (!drag.current) return;
    delete drag.current.card.dataset.moving;
    drag.current = null;
    movingKey = null;
    save();
  };
  useLayoutEffect(paintPins);
  return (
    <div className="threaded-pin-bar" data-pin-key={pin.key}>
      <div
        className="threaded-pin-handle"
        role="button"
        tabIndex={0}
        aria-label={`Move ${title}`}
        title="Drag to move"
        onKeyDown={nudge}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          const card = event.currentTarget.closest<HTMLElement>(".threaded-hover");
          if (!card) return;
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { dx: event.clientX - pin.x, dy: event.clientY - pin.y, width: card.offsetWidth, card };
          card.dataset.moving = "";
          movingKey = pin.key;
        }}
        onPointerMove={(event) => place(event.clientX, event.clientY)}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <svg viewBox="0 0 8 12" role="presentation" fill="currentColor">
          <circle cx="2" cy="2" r="1" /><circle cx="6" cy="2" r="1" /><circle cx="2" cy="6" r="1" /><circle cx="6" cy="6" r="1" /><circle cx="2" cy="10" r="1" /><circle cx="6" cy="10" r="1" />
        </svg>
        <span>{title}</span>
      </div>
      <button type="button" className="threaded-pin-close" title="Close" aria-label={`Close ${title}`} onClick={() => removePin(pin.key)}>
        <Icon name="X" aria-hidden />
      </button>
    </div>
  );
}

const MAX_COMPOSER_HEIGHT = 96;
const DRAFT_PREFIX = "threaded-draft:";
/** A draft stays in this window through a reload. */
const drafts = {
  get(id: string) {
    try {
      return sessionStorage.getItem(DRAFT_PREFIX + id);
    } catch {
      return null;
    }
  },
  set(id: string, text: string) {
    try {
      sessionStorage.setItem(DRAFT_PREFIX + id, text);
    } catch {
      // A full or closed store only costs the draft.
    }
  },
  delete(id: string) {
    try {
      sessionStorage.removeItem(DRAFT_PREFIX + id);
    } catch {
      // As above.
    }
  },
};

/** Input and a send button. The draft outlives the card. */
export function MiniComposer({ id, title, details, working, onSent }: { id: string; title: string; details?: ReactNode; working: boolean; onSent: () => void }) {
  const rpc = useRpc<typeof rpcContract>();
  const [text, setText] = useState(() => drafts.get(id) ?? "");
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [stopFailed, setStopFailed] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const fit = () => {
    const node = box.current;
    if (!node) return;
    node.style.height = "auto";
    node.style.height = `${Math.min(node.scrollHeight, MAX_COMPOSER_HEIGHT)}px`;
  };
  const write = (next: string) => {
    setText(next);
    setFailed(false);
    if (next) drafts.set(id, next);
    else drafts.delete(id);
  };
  // The thread's own status ends the wait: a stop is done when it is no longer working.
  useEffect(() => {
    if (working) return;
    setStopping(false);
    setStopFailed(false);
  }, [working]);
  const stop = () => {
    if (stopping) return;
    setStopping(true);
    setStopFailed(false);
    rpc.call("thread_stop", { id }).catch(() => {
      setStopping(false);
      setStopFailed(true);
    });
  };
  const send = () => {
    const message = text.trim();
    if (!message || sending) return;
    setSending(true);
    rpc.call("thread_send", { id, text: message }).then(
      () => {
        write("");
        setSending(false);
        requestAnimationFrame(fit);
        onSent();
      },
      () => {
        setFailed(true);
        setSending(false);
      },
    );
  };
  return (
    <form
      className="threaded-mini-composer"
      data-failed={failed || undefined}
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <textarea
        ref={box}
        rows={1}
        value={text}
        readOnly={sending}
        aria-label={`Message ${title}`}
        placeholder={failed ? "Not sent. Try again" : "Message this thread"}
        onChange={(event) => {
          write(event.target.value);
          fit();
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          send();
        }}
      />
      <div className="threaded-mini-footer">
        <div className="threaded-mini-details">{details}</div>
        {working ? (
          <button type="button" className="threaded-mini-stop" data-failed={stopFailed || undefined} disabled={stopping} title={stopFailed ? "Not stopped. Try again" : stopping ? "Stopping" : "Stop run"} aria-label="Stop run" onClick={stop}>
            <Icon name="Square" aria-hidden />
          </button>
        ) : null}
        {/* While it works, the send button appears for a draft, which queues. Never a submit button: the model control beside it must not send. */}
        {!working || text.trim() ? (
          <button type="button" className="threaded-mini-send" disabled={sending || !text.trim()} title={failed ? "Not sent. Try again" : working ? "Queue" : "Send"} aria-label={working ? "Queue" : "Send"} onClick={send}>
            <Icon name="CornerDownLeft" aria-hidden />
          </button>
        ) : null}
      </div>
    </form>
  );
}
