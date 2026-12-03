import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { experimental_useConversationOutline as useConversationOutline, useSdk } from "@get-bb/plugin-sdk/app";
import { indexOf, outlineOf, type Outline, type TimelineIndex, type Titles } from "./rows";
import { watchTimeline, type Debug, type Watch } from "./watch";

export type { Debug, Outline, TimelineIndex };

const EMPTY: TimelineIndex = { rank: new Map(), messages: [], hasOlder: false };

/**
 * The thread's timeline as an index, kept current by `watchTimeline` (`src/watch.ts`). `active` is
 * whether the bar is shown and the tab in view: while it is not, nothing is read.
 */
export function useTimeline(threadId: string, debug: Debug, active: boolean) {
  const sdk = useSdk();
  const log = useRef(debug);
  log.current = debug;
  const wanted = useRef(active);
  wanted.current = active;
  const [index, setIndex] = useState<TimelineIndex>(EMPTY);
  const watch = useRef<Watch | null>(null);

  useEffect(() => {
    setIndex(EMPTY);
    // Per thread: a delta then only reads the text of the rows that changed.
    const titles: Titles = new Map();
    const mine = watchTimeline(
      sdk,
      threadId,
      (rows, hasOlder) => setIndex(indexOf(rows, hasOlder, titles)),
      (event, data) => log.current(event, data),
      wanted.current,
    );
    watch.current = mine;
    return () => {
      mine.stop();
      watch.current = null;
    };
  }, [sdk, threadId]);

  useEffect(() => watch.current?.setActive(active), [active]);

  const loadOlder = useCallback(() => watch.current?.loadOlder(), []);
  return { index, loadOlder };
}

/**
 * Where each user message stands in the thread, for the turn counter, from BB's own list of the
 * thread's messages (`experimental_useConversationOutline`): every user message by the timeline's row
 * id, read and kept current by BB, so the counter needs no read of its own and no older pages. Null until BB has
 * read the whole thread, and while `enabled` is off (BB then makes no request).
 */
export function useTally(threadId: string, enabled: boolean): Outline | null {
  const { status, items } = useConversationOutline(threadId, "user", { enabled });
  return useMemo(() => (enabled && status === "ready" ? outlineOf(items) : null), [enabled, status, items]);
}
