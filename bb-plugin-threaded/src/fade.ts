// Activity Fade: thread and project titles drift to one colour the longer they sit quiet. Rows are never rendered for
// it: each mounted title registers here, and only the ones whose value changed get a new custom property.
import { activityAt } from "./activity.ts";
import { isWorking, type StoreThread } from "./store.ts";

const HOUR_MS = 3_600_000;
const FADE_STEPS = 100;
const MIN_TICK_MS = 60_000;
const CHANGE_WAIT_MS = 1000;
// Split so the build does not read the state name as a utility class.
const SHOWN = "vis" + "ible";

export const threadFadeKey = (id: string) => `t:${id}`;
export const projectFadeKey = (id: string) => `p:${id}`;

/** How far along the fade: 0 just active, 1 quiet for the whole duration. In hundredths, so small steps write nothing. */
export function fadeOf(lastActive: number, now: number, durationMs: number) {
  const share = Math.max(0, Math.min(1, (now - lastActive) / durationMs));
  return Math.round(share * FADE_STEPS) / FADE_STEPS;
}

type FadeThread = Pick<StoreThread, "id" | "projectId" | "parentThreadId" | "status" | "isArchived" | "isHidden" | "createdAt" | "updatedAt" | "latestAttentionAt" | "lastReadAt" | "experimental_statusChangedAt">;

// The newer of the two: the age a row shows is its update time, and attention can be far older.
const lastActive = (thread: FadeThread, now: number) => (isWorking(thread) ? now : activityAt(thread) || thread.createdAt);

/** When each thread and project last had activity. A parent counts its children's, a project all of its threads'. */
export function activityTimes(threads: Iterable<FadeThread>, now: number) {
  const listed = [...threads].filter((thread) => !thread.isArchived && !thread.isHidden);
  const parents = new Map(listed.map((thread) => [thread.id, thread.parentThreadId]));
  const times = new Map<string, number>();
  for (const thread of listed) {
    const at = lastActive(thread, now);
    const project = projectFadeKey(thread.projectId);
    if (at > (times.get(project) ?? -Infinity)) times.set(project, at);
    // Stops at anything already this recent, which also ends a parent loop.
    for (let id: string | null | undefined = thread.id; id && parents.has(id); id = parents.get(id)) {
      const key = threadFadeKey(id);
      if ((times.get(key) ?? -Infinity) >= at) break;
      times.set(key, at);
    }
  }
  return times;
}

type Painted = { style: { setProperty(name: string, value: string): void; removeProperty(name: string): unknown } };
const AGE = "--threaded-age";

export function createFadePaint() {
  const values = new Map<string, number>();
  const elements = new Map<string, Set<Painted>>();
  return {
    /** A mounted title takes its current value and follows it until the returned function is called. */
    register(key: string, element: Painted) {
      let set = elements.get(key);
      if (!set) elements.set(key, (set = new Set()));
      set.add(element);
      const value = values.get(key);
      if (value !== undefined) element.style.setProperty(AGE, String(value));
      return () => {
        set.delete(element);
        if (set.size === 0 && elements.get(key) === set) elements.delete(key);
        element.style.removeProperty(AGE);
      };
    },
    /** Writes only what changed; returns how many elements it touched. */
    update(next: ReadonlyMap<string, number>) {
      let written = 0;
      for (const [key, value] of next) {
        if (values.get(key) === value) continue;
        values.set(key, value);
        elements.get(key)?.forEach((element) => {
          element.style.setProperty(AGE, String(value));
          written += 1;
        });
      }
      for (const key of [...values.keys()]) {
        if (next.has(key)) continue;
        values.delete(key);
        elements.get(key)?.forEach((element) => {
          element.style.removeProperty(AGE);
          written += 1;
        });
      }
      return written;
    },
  };
}

export const fadePaint = createFadePaint();

type FadeStore = {
  threads: () => Iterable<FadeThread>;
  getThread: (id: string) => FadeThread | undefined;
  subscribeChanges: (listener: (ids: readonly string[]) => void) => () => void;
};

const signature = (thread: FadeThread | undefined) => (thread ? `${isWorking(thread)}:${activityAt(thread)}:${thread.parentThreadId}:${thread.isArchived}:${thread.isHidden}` : "");

/**
 * Runs only while the fade is on. Repaints when a thread's activity changes, at most once a second, and on one slow
 * clock (a hundredth of the duration) that stops while the tab is in the background.
 */
export function attachFade(store: FadeStore, hours: number) {
  const durationMs = hours * HOUR_MS;
  const tickMs = Math.max(MIN_TICK_MS, durationMs / FADE_STEPS);
  const seen = new Map<string, string>();
  for (const thread of store.threads()) seen.set(thread.id, signature(thread));
  const paint = () => {
    const now = Date.now();
    const next = new Map<string, number>();
    for (const [key, at] of activityTimes(store.threads(), now)) next.set(key, fadeOf(at, now, durationMs));
    fadePaint.update(next);
  };
  let waiting = 0;
  let clock = 0;
  const stopChanges = store.subscribeChanges((ids) => {
    let moved = false;
    for (const id of ids) {
      const now = signature(store.getThread(id));
      if (seen.get(id) === now) continue;
      moved = true;
      if (now) seen.set(id, now);
      else seen.delete(id);
    }
    if (!moved || waiting) return;
    waiting = window.setTimeout(() => {
      waiting = 0;
      paint();
    }, CHANGE_WAIT_MS);
  });
  const startClock = () => {
    if (!clock) clock = window.setInterval(paint, tickMs);
  };
  const stopClock = () => {
    if (clock) window.clearInterval(clock);
    clock = 0;
  };
  const onVisibility = () => {
    if (document.visibilityState === SHOWN) {
      paint();
      startClock();
    } else stopClock();
  };
  paint();
  if (document.visibilityState === SHOWN) startClock();
  document.addEventListener("visibilitychange", onVisibility);
  return () => {
    stopChanges();
    stopClock();
    if (waiting) window.clearTimeout(waiting);
    document.removeEventListener("visibilitychange", onVisibility);
  };
}
