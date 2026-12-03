import type { useSdk } from "@get-bb/plugin-sdk/app";
import { createBox, type Box, type Live } from "./box.ts";
import { mayHoldThinking, onBoxedLineToggle, paneThread, scrollers } from "./dom.ts";
import { watchLatest, type Latest } from "./latest.ts";
import type { Thought } from "./model.ts";

type Sdk = Pick<ReturnType<typeof useSdk>, "subscribe" | "threads">;

/** What the controller needs from the page's React side. */
export interface Host extends Live {
  /** Whether each thread on the page is working, filled by `ThreadWatch`; a thread not in it is not known to be. */
  working: ReadonlyMap<string, boolean>;
  /** Told the threads the page's timelines show, space-separated and sorted, each time the controller looks. */
  onThreads(threads: string): void;
}

/** What the box's own element matches, so its changes are not looked at. */
const OWN = ".open-thinking-box";

interface Followed {
  watch: Latest;
  thought: Thought | null;
}

/**
 * Starts the thinking box on every timeline on the page; returns what stops it and what repaints the look.
 *
 * A timeline shows its box while its thread is working and has a thought. The text comes from `watchLatest` (one
 * short read per burst of signals about reasoning, only while the thread works); whether the thread is working
 * from `host.working`, which the caller keeps, calling `sync` after it changes. One observer on the page root looks only at added nodes that are or hold a row or a scroller
 * (a thread opened, a pane split). Nothing runs while the tab is in the background; one look on return catches up.
 */
export function startThinkingBox(sdk: Sdk, host: Host): { stop(): void; restyle(): void; sync(): void } {
  const followed = new Map<string, Followed>();
  const boxes = new Map<Element, Box>();
  const root = document.getElementById("root") ?? document.body;
  let observing = false;

  const sync = () => {
    if (document.hidden) return;
    const panes = scrollers().map((scroller) => ({ scroller, thread: paneThread(scroller) }));
    const threads = new Set<string>();
    for (const { thread } of panes) if (thread) threads.add(thread);
    host.onThreads([...threads].sort().join(" "));

    for (const [thread, one] of followed) {
      if (threads.has(thread)) continue;
      one.watch.stop();
      followed.delete(thread);
    }
    for (const thread of threads) {
      let one = followed.get(thread);
      if (!one) {
        const made: Followed = { thought: null, watch: watchLatest(sdk, thread, (thought) => {
          made.thought = thought;
          sync();
        }) };
        followed.set(thread, (one = made));
      }
      one.watch.setActive(host.working.get(thread) === true);
    }

    const onPage = new Set<Element>();
    for (const { scroller, thread } of panes) {
      onPage.add(scroller);
      let box = boxes.get(scroller);
      const one = thread ? followed.get(thread) : undefined;
      const working = thread ? host.working.get(thread) === true : false;
      // A thread that is not working keeps no thought: the next turn must not start with this one's.
      if (one && !working) one.thought = null;
      const thought = one && working ? one.thought : null;
      if (!thought) {
        box?.hide();
        continue;
      }
      if (!box) boxes.set(scroller, (box = createBox(scroller, host)));
      box.show(thought);
    }
    for (const [scroller, box] of boxes) {
      if (onPage.has(scroller)) continue;
      box.dispose();
      boxes.delete(scroller);
    }
  };

  /** BB's live "Thinking…" line would open the text the box already shows: its click does nothing while a box sits under it. */
  const onClick = (event: MouseEvent) => {
    if (!onBoxedLineToggle(event.target, [...boxes.values()].filter((box) => box.host.isConnected).map((box) => box.host))) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  document.addEventListener("click", onClick, true);

  const observer = new MutationObserver((records) => {
    for (const record of records) {
      // The box's own words and its status line change every moment: not a reason to look at the page.
      if (record.target instanceof Element && record.target.closest(OWN)) continue;
      for (const node of record.addedNodes) if (mayHoldThinking(node)) return sync();
    }
  });
  const observe = () => {
    if (observing) return;
    observing = true;
    observer.observe(root, { childList: true, subtree: true });
  };
  const unobserve = () => {
    observing = false;
    observer.disconnect();
  };
  const onVisibility = () => {
    if (document.hidden) {
      unobserve();
      for (const one of followed.values()) one.watch.setActive(false);
    } else {
      observe();
      sync();
    }
  };

  document.addEventListener("visibilitychange", onVisibility);
  if (!document.hidden) observe();
  sync();

  return {
    sync,
    restyle() {
      for (const box of boxes.values()) box.restyle();
    },
    stop() {
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("click", onClick, true);
      unobserve();
      for (const one of followed.values()) one.watch.stop();
      followed.clear();
      for (const box of boxes.values()) box.dispose();
      boxes.clear();
    },
  };
}
