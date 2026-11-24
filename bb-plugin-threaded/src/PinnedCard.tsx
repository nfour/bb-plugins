// Hover cards kept on screen: which are open, their title bar and its drag. They are saved, so a reload brings them back.
// A drag writes the card's position straight to its style, so moving one renders nothing.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type DragEvent, type KeyboardEvent, type ReactNode } from "react";
import { experimental_Icon as Icon, useRpc, useSdk } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { createAttachments } from "./attachments";
import { Spinner } from "./Spinner";
import { clampPin, PIN_BAR, PIN_PUSH, pinPlace, pushedX } from "./hoverInfo";
import { samePins } from "./saved";
import { MAX_PINS, type PinnedSpot, type SendAttachment } from "./shared";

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

let calledOut: HTMLElement | null = null;
/** Lights up a kept card while its row is pointed at, in place of opening a second card. Touches only that element. */
export function callOutPin(key: string | null) {
  const card = key === null ? null : document.querySelector<HTMLElement>(`.threaded-pin-bar[data-pin-key="${CSS.escape(key)}"]`)?.closest<HTMLElement>(".threaded-hover") ?? null;
  if (card === calledOut) return;
  calledOut?.removeAttribute("data-called");
  card?.setAttribute("data-called", "");
  calledOut = card;
}

/** The card just floated and how far it was pushed; its bar plays the push when it mounts. */
let pushed: { key: string; by: number } | null = null;
const PUSH_MS = 300;

/** Slides a card the last `by` pixels to where it already is, overshooting a little as if shoved. */
function playPush(card: HTMLElement, by: number) {
  if (by <= 0 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  card.animate({ translate: [`${-by}px 0`, "0 0"] }, { duration: PUSH_MS, easing: "cubic-bezier(0.22, 1.3, 0.36, 1)" });
}

const CLOSE_MS = 100;
const closing = new Set<string>();

/** The X on a kept card: it slides back toward the sidebar by the distance it was pushed, fading, then goes. */
export function closePin(key: string) {
  if (closing.has(key)) return;
  const card = document.querySelector<HTMLElement>(`.threaded-pin-bar[data-pin-key="${CSS.escape(key)}"]`)?.closest<HTMLElement>(".threaded-hover");
  if (!card || matchMedia("(prefers-reduced-motion: reduce)").matches) return removePin(key);
  closing.add(key);
  card.style.pointerEvents = "none";
  const done = () => {
    closing.delete(key);
    removePin(key);
  };
  card.animate({ translate: ["0 0", `${-PIN_PUSH}px 0`], opacity: [1, 0] }, { duration: CLOSE_MS, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "forwards" }).finished.then(done, done);
}

/** Keeps the open card, its new title bar just above it, pushed a little away from the sidebar. */
export function addPin(key: string, card: HTMLElement) {
  if (isPinnedKey(key)) return;
  const rect = card.getBoundingClientRect();
  const { x: from, y } = clampPin(rect.left, rect.top - PIN_BAR, rect.width, innerWidth, innerHeight);
  const x = pushedX(from, rect.width, innerWidth);
  pushed = { key, by: x - from };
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

// An arrow out of a box: the card leaves the sidebar and floats. A pin here read as BB's Pin.
export const FLOAT_ICON = (
  <svg viewBox="0 0 16 16" role="presentation" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9.5 2.5h4v4M13.5 2.500L8 8M6.500 3.500h-3v9h9v-3" />
  </svg>
);

/** Top right of a project's card: turns it into an overlay. A thread's card has Float in its actions row instead. */
export function PinButton({ onPin }: { onPin: (card: HTMLElement) => void }) {
  return (
    <button
      type="button"
      className="threaded-hover-keep"
      data-threaded-tip="Float this card"
      aria-label="Float this card on top"
      onClick={(event) => {
        const card = event.currentTarget.closest<HTMLElement>(".threaded-hover");
        if (card) onPin(card);
      }}
    >
      {FLOAT_ICON}
    </button>
  );
}

/** `children` sit at the bar's right, outside the handle, so pressing them never starts a drag. */
export function PinBar({ pin, title, children }: { pin: Pinned; title: string; children?: ReactNode }) {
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
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (pushed?.key !== pin.key) return;
    const card = bar.current?.closest<HTMLElement>(".threaded-hover");
    if (card) playPush(card, pushed.by);
    pushed = null;
  }, [pin.key]);
  return (
    <div ref={bar} className="threaded-pin-bar" data-pin-key={pin.key}>
      <div
        className="threaded-pin-handle"
        role="button"
        tabIndex={0}
        aria-label={`Move ${title}`}
        data-threaded-tip="Drag to move"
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
      {children}
      <button type="button" className="threaded-pin-close" data-threaded-tip="Close" aria-label={`Close ${title}`} onClick={() => closePin(pin.key)}>
        <Icon name="X" aria-hidden />
      </button>
    </div>
  );
}

const MAX_COMPOSER_HEIGHT = 96;
/** BB's Composer placeholder (the SDK does not export it), without its @ mention half: this box has no mentions. */
const COMPOSER_PLACEHOLDER = "Ask for a follow-up.";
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
type Upload = (projectId: string, file: File) => Promise<SendAttachment>;
let uploadFile: Upload = () => Promise.reject(new Error("No composer yet"));
const attachments = createAttachments<File>({
  upload: (projectId, file) => uploadFile(projectId, file),
  makeUrl: (file) => URL.createObjectURL(file),
  dropUrl: (url) => URL.revokeObjectURL(url),
});

/** Not in the card's tree: a hover card can close while the file dialog is up, and the choice still lands. */
function pickFiles(onPick: (files: File[]) => void) {
  const input = document.createElement("input");
  input.type = "file";
  input.multiple = true;
  input.onchange = () => onPick([...(input.files ?? [])]);
  input.click();
}

const carriesFiles = (event: DragEvent) => [...event.dataTransfer.types].includes("Files");

export function MiniComposer({ id, projectId, title, details, working, onSent, rows }: { rows: number; id: string; projectId: string; title: string; details?: ReactNode; working: boolean; onSent: () => void }) {
  const rpc = useRpc<typeof rpcContract>();
  const sdk = useSdk();
  uploadFile = (project, file) =>
    sdk.projects.attachments.upload({ projectId: project, clientFile: file, filename: file.name || "pasted-image.png", ...(file.type ? { mimeType: file.type } : {}) }) as Promise<SendAttachment>;
  const attached = useSyncExternalStore(
    (listener) => attachments.subscribe(id, listener),
    () => attachments.list(id),
  );
  const [dropping, setDropping] = useState(false);
  const [tooMany, setTooMany] = useState(false);
  const attach = (files: readonly File[]) => {
    if (files.length === 0) return;
    setFailed(false);
    setTooMany(attachments.add(id, projectId, files) > 0);
  };
  const uploading = attached.some((item) => item.state === "uploading");
  const hasFiles = attached.some((item) => item.state === "ready");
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
  useLayoutEffect(fit, [rows]);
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
    const files = attachments.ready(id);
    if ((!message && files.length === 0) || sending || attachments.busy(id)) return;
    setSending(true);
    rpc.call("thread_send", { id, text: message, attachments: files }).then(
      () => {
        write("");
        attachments.clearSent(id);
        setTooMany(false);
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
      data-dropping={dropping || undefined}
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
      onDragEnter={(event) => {
        if (carriesFiles(event)) setDropping(true);
      }}
      onDragOver={(event) => {
        if (!carriesFiles(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false);
      }}
      onDrop={(event) => {
        if (!carriesFiles(event)) return;
        event.preventDefault();
        setDropping(false);
        attach([...event.dataTransfer.files]);
      }}
    >
      {attached.length ? (
        <div className="threaded-mini-files">
          {attached.map((item) => (
            <span key={item.key} className="threaded-mini-file" data-state={item.state} data-image={item.url ? "" : undefined} data-threaded-tip={item.state === "failed" ? `${item.name} did not upload` : item.name}>
              {item.url ? <img src={item.url} alt={item.name} /> : <span className="threaded-mini-file-name">{item.name}</span>}
              {item.state === "uploading" ? <span className="threaded-mini-file-wait" aria-label="Uploading"><Spinner /></span> : null}
              <button type="button" aria-label={`Remove ${item.name}`} onClick={() => attachments.remove(id, item.key)}>
                <Icon name="X" aria-hidden />
              </button>
            </span>
          ))}
          {tooMany ? <span className="threaded-mini-file-note">Up to 10 files</span> : null}
        </div>
      ) : null}
      <textarea
        ref={box}
        rows={rows}
        value={text}
        readOnly={sending}
        aria-label={`Message ${title}`}
        placeholder={failed ? "Not sent. Try again" : COMPOSER_PLACEHOLDER}
        onChange={(event) => {
          write(event.target.value);
          fit();
        }}
        onPaste={(event) => {
          const pasted = [...event.clipboardData.files];
          if (pasted.length === 0) return;
          event.preventDefault();
          attach(pasted);
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          send();
        }}
      />
      <div className="threaded-mini-footer">
        <div className="threaded-mini-details">{details}</div>
        <button type="button" className="threaded-mini-attach" data-threaded-tip="Attach files" aria-label="Attach files" onClick={() => pickFiles(attach)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m21 12-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l9-9a3.7 3.7 0 0 1 5.2 5.2l-9 9a1.8 1.8 0 0 1-2.6-2.6l8.3-8.3" />
          </svg>
        </button>
        {working ? (
          <button type="button" className="threaded-mini-stop" data-failed={stopFailed || undefined} disabled={stopping} data-threaded-tip={stopFailed ? "Not stopped. Try again" : stopping ? "Stopping" : "Stop run"} aria-label="Stop run" onClick={stop}>
            <Icon name="Square" aria-hidden />
          </button>
        ) : null}
        {/* While it works, the send button appears for a draft, which queues. Never a submit button: the model control beside it must not send. */}
        {!working || text.trim() || hasFiles ? (
          <button type="button" className="threaded-mini-send" disabled={sending || uploading || (!text.trim() && !hasFiles)} data-threaded-tip={failed ? "Not sent. Try again" : uploading ? "Uploading" : working ? "Queue" : "Send"} aria-label={working ? "Queue" : "Send"} onClick={send}>
            <Icon name="CornerDownLeft" aria-hidden />
          </button>
        ) : null}
      </div>
    </form>
  );
}
