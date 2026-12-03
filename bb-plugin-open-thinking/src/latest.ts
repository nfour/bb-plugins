import type { useSdk } from "@get-bb/plugin-sdk/app";
import { latestThought, mayChangeThought, type Thought } from "./model.ts";

type Sdk = Pick<ReturnType<typeof useSdk>, "subscribe" | "threads">;

/** A burst of signals is read once it has been quiet this long... */
export const QUIET_MS = 250;
/** ...or once its first signal is this old, so a stream that never pauses still refreshes. */
export const MAX_WAIT_MS = 700;
/** Where a failed read waits before it is tried again. */
export const RETRY_MS = 3000;

export interface Latest {
  /** Whether the thread is worked on and the page in view. Off: nothing is read; on: one read, then one per signal. */
  setActive(on: boolean): void;
  stop(): void;
}

/**
 * Follows one thread's newest thought and calls `publish` with it (`null` when there is none).
 *
 * The thought's text is not in a delta that leaves tool content out, and the page's own rows hold it only while
 * their group is open, so this reads the newest segment of the timeline in full: about 45 KB, a few milliseconds,
 * once per burst of signals that can change a thought, and only while the thread is working. Uses the global
 * timers so the tests drive it with `mock.timers`.
 */
export function watchLatest(sdk: Sdk, threadId: string, publish: (thought: Thought | null) => void): Latest {
  let active = false;
  let disposed = false;
  let stale = true;
  let issued = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let waitingSince = 0;
  const controller = new AbortController();

  const read = async () => {
    timer = undefined;
    waitingSince = 0;
    if (disposed || !active) return;
    stale = false;
    // Answers can arrive out of order; only the newest request's is used.
    const mine = ++issued;
    try {
      const page = await sdk.threads.timeline({ threadId, segmentLimit: "1", signal: controller.signal });
      if (disposed || mine !== issued) return;
      publish(latestThought(page));
    } catch {
      if (disposed || mine !== issued) return;
      stale = true;
      timer = setTimeout(read, RETRY_MS);
    }
  };

  const unsubscribe = sdk.subscribe({
    event: "thread:changed",
    threadId,
    callback: ({ changes, metadata }) => {
      if (!mayChangeThought(changes, metadata?.eventTypes)) return;
      stale = true;
      if (!active) return;
      const now = Date.now();
      waitingSince ||= now;
      clearTimeout(timer);
      timer = setTimeout(read, Math.min(QUIET_MS, waitingSince + MAX_WAIT_MS - now));
    },
  });

  return {
    setActive(on) {
      if (on === active) return;
      active = on;
      if (on) {
        if (stale) void read();
        return;
      }
      clearTimeout(timer);
      timer = undefined;
      waitingSince = 0;
    },
    stop() {
      disposed = true;
      controller.abort();
      clearTimeout(timer);
      unsubscribe();
    },
  };
}
