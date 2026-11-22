// The right-click menu on a project title. Renders nothing and listens to nothing until it is open.
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useBbNavigate } from "@get-bb/plugin-sdk/app";
import { setPanelOpen } from "./Panel";

const WIDTH = 190;
const HEIGHT = 120;
const MARGIN = 8;
// Split so the build does not read a utility word here.
const LEFT_WINDOW = "bl" + "ur";

type Spot = { projectId: string; left: number; top: number };
let show: ((spot: Spot) => void) | null = null;

/** Opens the menu for the project title under the event; false when it is not on one. */
export function openProjectMenu(target: Element, x: number, y: number): boolean {
  const projectId = target.closest?.("[data-threaded-project]")?.getAttribute("data-threaded-project");
  if (!projectId || !show) return false;
  show({ projectId, left: Math.min(x, innerWidth - WIDTH - MARGIN), top: Math.min(y, innerHeight - HEIGHT - MARGIN) });
  return true;
}

export function ProjectMenu({ hide }: { hide: (projectId: string) => void }) {
  const [spot, setSpot] = useState<Spot | null>(null);
  const navigate = useBbNavigate();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    show = setSpot;
    return () => {
      show = null;
    };
  }, []);
  useEffect(() => {
    if (!spot) return;
    box.current?.querySelector("button")?.focus();
    const close = () => setSpot(null);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    const onDown = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) close();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener(LEFT_WINDOW, close);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener(LEFT_WINDOW, close);
    };
  }, [spot]);
  if (!spot) return null;
  const run = (work: () => void) => () => {
    setSpot(null);
    work();
  };
  const style: CSSProperties = { left: spot.left, top: spot.top, width: WIDTH, zIndex: 50, padding: 4, pointerEvents: "auto" };
  return createPortal(
    <div ref={box} className="threaded-card" role="menu" aria-label="Project" style={style}>
      <div className="threaded-segment" style={{ flexDirection: "column", background: "none" }}>
        <button type="button" role="menuitem" onClick={run(() => navigate.toProject(spot.projectId))}>Open Project</button>
        <button type="button" role="menuitem" onClick={run(() => hide(spot.projectId))}>Remove From List</button>
        <button type="button" role="menuitem" onClick={run(() => setPanelOpen(true))}>Threaded Settings</button>
      </div>
    </div>,
    document.body,
  );
}
