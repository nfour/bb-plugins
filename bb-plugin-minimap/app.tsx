// bb-plugin-minimap — frontend entry.
//
// One strip per timeline, beside its scroller. A thread pane's strip is mounted by an item in BB's thread rail (one per
// pane); an app overlay mounts the ones for timelines with no rail (side-panel chats), read off the page. React and
// @get-bb/plugin-sdk/app are provided by BB at load time, never bundled.
import { useEffect, useMemo, useState } from "react";
import { definePluginApp, useBbContext, type ExperimentalThreadRailProps } from "@get-bb/plugin-sdk/app";
import { Minimap } from "./src/Minimap";
import { Panel, SettingsPage } from "./src/Panel";
import { stripOptions, useOptions } from "./src/options";
import { threadMenu } from "./src/ThreadMenu";
import { inBackground } from "./src/tab";
import { ANCHOR, hasRail } from "./src/dom";
import "./src/styles.css";

/** Where the last read of the settings is kept, so the next page load can take the scrollbar away before the settings arrive. */
const BAR_KEY = "minimap:bar";
const BAR_ATTR = "data-minimap-bar";
try {
  if (localStorage.getItem(BAR_KEY) === "1") document.documentElement.setAttribute(BAR_ATTR, "");
} catch {
  // No storage: the attribute is set when the settings are read.
}

/** Marks the page (CSS takes every thread's scrollbar away from its first paint) and remembers it for the next load. */
function markScrollbar(replaced: boolean): void {
  document.documentElement.toggleAttribute(BAR_ATTR, replaced);
  try {
    localStorage.setItem(BAR_KEY, replaced ? "1" : "0");
  } catch {
    // Nothing to keep it in; the next load reads the settings.
  }
}

/** The longest a thread waits for an idle moment before its strip is mounted anyway. */
const IDLE_WAIT_MS = 1500;
/** Where there is no idle callback (Safari), how long after the thread's paint the strip waits instead. */
const NO_IDLE_WAIT_MS = 200;

/** Run `callback` once the page is idle, or after `IDLE_WAIT_MS` at the latest; returns a canceller. */
function whenIdle(callback: () => void): () => void {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(callback, { timeout: IDLE_WAIT_MS });
    return () => cancelIdleCallback(id);
  }
  const id = window.setTimeout(callback, NO_IDLE_WAIT_MS);
  return () => window.clearTimeout(id);
}

/**
 * The thread whose strip may mount: `threadId` once the page has drawn it and gone
 * idle, `null` until then. Opening a thread is BB's busiest moment, and the strip is
 * not needed to read it, so its own fetch and setup wait their turn. `atOnce` skips the wait.
 */
function useSettled(threadId: string | null, atOnce?: () => boolean): string | null {
  const [settled, setSettled] = useState<string | null>(null);
  useEffect(() => {
    if (threadId === null) return;
    if (atOnce?.()) {
      setSettled(threadId);
      return;
    }
    let idle = () => {};
    // Two frames: the first runs before the new thread's paint, the second after it.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        frame = 0;
        idle = whenIdle(() => setSettled(threadId));
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      idle();
    };
  }, [threadId]);
  return settled === threadId ? settled : null;
}

/** How often the page is looked at for timelines without a rail that opened, closed or changed thread. */
const PANE_SCAN_MS = 1000;

/**
 * The threads of the timelines on the page that BB draws no rail beside (side-panel chats; every timeline on a BB without
 * the rail). No slot tells a plugin about them, so they are read off the page: a timeline's rows carry their thread's id
 * as the start of `data-timeline-row-id`.
 */
function looseThreads(): string[] {
  const ids: string[] = [];
  for (const scroller of document.querySelectorAll("[data-page-scroll-viewport]")) {
    if (hasRail(scroller)) continue;
    const id = scroller.querySelector("[data-timeline-row-id]")?.getAttribute("data-timeline-row-id");
    const thread = id ? id.slice(0, id.indexOf(":")) : "";
    if (thread && !ids.includes(thread)) ids.push(thread);
  }
  return ids;
}

/**
 * The rail-less threads that may have a strip. It starts once the focused thread has settled (see `useSettled`), then a
 * cheap look at the page once a second finds those that opened, closed or switched thread, with no observer on the rows.
 */
function useLooseThreads(settled: string | null): string[] {
  const [threads, setThreads] = useState<string[]>([]);
  useEffect(() => {
    if (settled === null) return;
    const scan = () => {
      const next = looseThreads();
      setThreads((now) => (now.length === next.length && now.every((id, at) => id === next[at]) ? now : next));
    };
    scan();
    // Not while the tab is in the background; once when it comes back.
    const tick = () => {
      if (!inBackground()) scan();
    };
    const timer = window.setInterval(tick, PANE_SCAN_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [settled]);
  return threads;
}

/** The options as a strip takes them: one object per change, so it is told when an option moved and not on every render. */
function useStrip() {
  const options = useOptions();
  const next = stripOptions(options);
  const key = JSON.stringify(next);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const strip = useMemo(() => next, [key]);
  // Not before the saved settings are known: a strip switched off would otherwise flash on every thread.
  return { options, strip, live: options.ready && options.enabled };
}

/** Whether the page has more than one thread pane. A pane opened beside another gets its strip at once. */
const split = () => document.querySelectorAll(`.${ANCHOR}`).length > 1;

/**
 * Minimap's item in a thread pane's rail. It draws nothing there: the empty element says which pane the item belongs to,
 * and the strip goes beside that pane's scroller, over its full height. BB keeps the item mounted where the pane is too
 * narrow to show the rail, so the strip is there on narrow panes too.
 */
function RailPane({ threadId }: ExperimentalThreadRailProps) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const { options, strip, live } = useStrip();
  const settled = useSettled(threadId, split);
  return (
    <>
      <span ref={setAnchor} className={ANCHOR} />
      {live && settled && anchor ? <Minimap key={settled} threadId={settled} anchor={anchor} options={strip} loadHistory={options.loadHistory} /> : null}
    </>
  );
}

function Overlay() {
  const { threadId } = useBbContext();
  const { options, strip, live } = useStrip();
  const settled = useSettled(threadId);
  const threads = useLooseThreads(settled);
  const replaced = live && options.hideScrollbar;
  useEffect(() => {
    // Not before the settings are known: a page that has not read them keeps what the last read said.
    if (options.ready) markScrollbar(replaced);
  }, [options.ready, replaced]);
  return (
    <>
      {live ? threads.map((id) => <Minimap key={id} threadId={id} options={strip} loadHistory={options.loadHistory} />) : null}
      <Panel />
    </>
  );
}

export default definePluginApp((app) => {
  app.slots.experimental_appOverlay({ id: "minimap", component: Overlay });
  // Not on a BB without the rail: there the overlay finds every timeline itself.
  app.slots.experimental_threadRail?.({ id: "anchor", component: RailPane });
  app.slots.experimental_threadAction(threadMenu);
  app.slots.settingsSection({ id: "minimap", title: "Minimap", description: "The strip that stands in for the scrollbar.", component: SettingsPage });
});
