import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { experimental_Icon as Icon, useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { LookRows } from "./PanelLook";
import { useOptions } from "./options";
import { setPanelOpen, usePanelOpen } from "./panelState";
import { HELP, LABELS, PANEL_LAYOUT, type SettingKey } from "./shared";

// The window event's name, joined so the build's utility scan does not read it as a class.
const SIZE = ["res", "ize"].join("");

/** One setting: its label and help, and the switch. `off` greys it out and stops it, for a setting that acts only while another is on. */
function Row({ name, off }: { name: SettingKey; off?: boolean }) {
  const rpc = useRpc<typeof rpcContract>();
  const options = useOptions();
  const on = options[name];
  return (
    <div className="open-thinking-opt" data-off={off ? "" : undefined}>
      <div className="open-thinking-opt-text">
        <b>{LABELS[name]}</b>
        <span>{HELP[name]}</span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={LABELS[name]}
        disabled={off}
        className="open-thinking-switch"
        onClick={() => void rpc.call("set_setting", { key: name, value: !on }).catch(() => {})}
      />
    </div>
  );
}

/** The switches, in the order of `PANEL_LAYOUT`. The thread's own options sit idle while the thinking box is on. */
function Content() {
  const options = useOptions();
  return (
    <div className="open-thinking-panel-body">
      {PANEL_LAYOUT.map((group) => {
        const off = !options[group.key];
        return (
          <div className="open-thinking-group" key={group.key}>
            <Row name={group.key} />
            <div className="open-thinking-children">
              {group.children.map((name) => (
                <Row key={name} name={name} off={off} />
              ))}
              {group.key === "enabled" ? <LookRows off={off} /> : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** How much of the panel must stay on screen, so it can always be grabbed again. */
const KEEP = 48;
type Spot = { x: number; y: number };

/** Where the panel appears: the top left of the thread's timeline. */
function home(): Spot {
  const rect = document.querySelector("[data-page-scroll-viewport]")?.getBoundingClientRect();
  return rect && rect.width > 0 ? { x: rect.left + 16, y: rect.top + 16 } : { x: 16, y: 64 };
}

const clampSpot = (spot: Spot, width: number): Spot => ({
  x: Math.min(window.innerWidth - KEEP, Math.max(KEEP - width, spot.x)),
  y: Math.min(window.innerHeight - KEEP, Math.max(0, spot.y)),
});

/** Where the panel was last left: a setting write remounts the page's plugin content, and the panel must not jump back. */
let lastSpot: Spot | null = null;

/** Where the panel is, and the handlers that move it by its title bar. */
function useDrag() {
  const box = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<Spot>(() => lastSpot ?? home());
  const grab = useRef<{ dx: number; dy: number; width: number } | null>(null);
  useEffect(() => {
    lastSpot = spot;
  }, [spot]);
  const onDown = (event: ReactPointerEvent<HTMLElement>) => {
    const el = box.current;
    if (!el || event.button !== 0 || (event.target as HTMLElement).closest("button")) return;
    const rect = el.getBoundingClientRect();
    grab.current = { dx: event.clientX - rect.left, dy: event.clientY - rect.top, width: rect.width };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onMove = (event: ReactPointerEvent<HTMLElement>) => {
    const held = grab.current;
    if (held) setSpot(clampSpot({ x: event.clientX - held.dx, y: event.clientY - held.dy }, held.width));
  };
  const onUp = () => {
    grab.current = null;
  };
  useEffect(() => {
    const fit = () => setSpot((now) => clampSpot(now, box.current?.offsetWidth ?? 460));
    window.addEventListener(SIZE, fit);
    return () => window.removeEventListener(SIZE, fit);
  }, []);
  return { box, spot, handlers: { onPointerDown: onDown, onPointerMove: onMove, onPointerUp: onUp, onPointerCancel: onUp } };
}

function Body() {
  const { box, spot, handlers } = useDrag();
  useEffect(() => {
    const close = (event: KeyboardEvent) => event.key === "Escape" && setPanelOpen(false);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);
  return (
    <div ref={box} className="open-thinking-panel" role="dialog" aria-label="Open Thinking settings" style={{ left: spot.x, top: spot.y } as CSSProperties}>
      <div className="open-thinking-titlebar" {...handlers} title="Drag to move">
        <Icon name="AiBrain01" />
        <b>Open Thinking settings</b>
        <button type="button" aria-label="Close" onClick={() => setPanelOpen(false)}>
          <svg viewBox="0 0 24 24" width="14" height="14" aria-label="Close">
            <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <Content />
    </div>
  );
}

/** The same switches as a section of BB's settings page, in the page's own flow instead of floating. */
export function SettingsPage() {
  return (
    <div className="open-thinking-panel" data-page="">
      <div className="open-thinking-titlebar" data-page="">
        <b>Settings</b>
      </div>
      <Content />
    </div>
  );
}

/** The settings, floating over the chat while the thread's actions menu has opened them. */
export function Panel() {
  return usePanelOpen() ? <Body /> : null;
}
