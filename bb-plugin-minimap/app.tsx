// bb-plugin-minimap — frontend entry.
//
// An app overlay (React, knows the focused thread; the others of a split workspace are read
// off the page) that mounts one strip per thread beside its timeline's scroller. React and @get-bb/plugin-sdk/app are provided by BB
// at load time, never bundled.
import { useEffect, useMemo, useState } from "react";
import { definePluginApp, useBbContext } from "@get-bb/plugin-sdk/app";
import { Minimap } from "./src/Minimap";
import { Panel, SettingsPage } from "./src/Panel";
import { stripOptions, useOptions } from "./src/options";
import { threadMenu } from "./src/ThreadMenu";
import { inBackground } from "./src/tab";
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
 * not needed to read it, so its own fetch and setup wait their turn.
 */
function useSettled(threadId: string | null): string | null {
  const [settled, setSettled] = useState<string | null>(null);
  useEffect(() => {
    if (threadId === null) return;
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

/** How often the page is looked at for panes that opened, closed or changed thread. */
const PANE_SCAN_MS = 1000;

/**
 * The threads whose timelines are on the page: one for a single thread, one per pane in a split workspace. BB hands a
 * plugin only the focused one (`useBbContext`), so the rest are read off the page: a timeline's rows carry their
 * thread's id as the start of `data-timeline-row-id`.
 */
function paneThreads(): string[] {
  const ids: string[] = [];
  for (const scroller of document.querySelectorAll("[data-page-scroll-viewport]")) {
    const id = scroller.querySelector("[data-timeline-row-id]")?.getAttribute("data-timeline-row-id");
    const thread = id ? id.slice(0, id.indexOf(":")) : "";
    if (thread && !ids.includes(thread)) ids.push(thread);
  }
  return ids;
}

/**
 * Every thread that may have a strip. It starts once the focused thread has settled (see `useSettled`), then a cheap look
 * at the page once a second finds panes that opened, closed or switched thread, with no observer on the rows.
 */
function usePaneThreads(settled: string | null): string[] {
  const [threads, setThreads] = useState<string[]>([]);
  useEffect(() => {
    if (settled === null) return;
    const scan = () => {
      const next = paneThreads();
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

function Overlay() {
  const { threadId } = useBbContext();
  const options = useOptions();
  const { ready, enabled, loadHistory } = options;
  const settled = useSettled(threadId);
  const threads = usePaneThreads(settled);
  // One object per change, so the strip is told when an option moved and not on every render.
  const next = stripOptions(options);
  const key = JSON.stringify(next);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const strip = useMemo(() => next, [key]);
  // Not before the saved settings are known: a strip switched off would otherwise flash on every thread.
  const live = ready && enabled;
  const replaced = live && options.hideScrollbar;
  useEffect(() => {
    // Not before the settings are known: a page that has not read them keeps what the last read said.
    if (ready) markScrollbar(replaced);
  }, [ready, replaced]);
  return (
    <>
      {live ? threads.map((id) => <Minimap key={id} threadId={id} options={strip} loadHistory={loadHistory} />) : null}
      <Panel />
    </>
  );
}

export default definePluginApp((app) => {
  app.slots.experimental_appOverlay({ id: "minimap", component: Overlay });
  app.slots.experimental_threadAction(threadMenu);
  app.slots.settingsSection({ id: "minimap", title: "Minimap", description: "The strip that stands in for the scrollbar.", component: SettingsPage });
});
