// "Animate all": for a few seconds every thread outside Settled shows as working, so the animation settings can be
// judged on the whole list. Only the page's copy changes; nothing is written and bb's own state is untouched.
import { sectionOf } from "./layout.ts";
import { isWorking, type StoreThread } from "./store.ts";

/** How long the preview lasts. */
export const DEMO_MS = 10_000;

let until = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());

export const getDemoUntil = () => until;
export const subscribeDemo = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Starts the preview, or runs it again from the start. */
export function startDemo(ms = DEMO_MS, now = Date.now()) {
  until = now + ms;
  if (timer) clearTimeout(timer);
  timer = setTimeout(stopDemo, ms);
  tell();
}

export function stopDemo() {
  if (timer) clearTimeout(timer);
  timer = null;
  if (until === 0) return;
  until = 0;
  tell();
}

/**
 * The threads as the preview shows them: a thread that would stay where it is turns working. One that rests in Settled,
 * or sits under a thread that does, is left alone: working would lift it out into Active and change the list.
 */
export function demoThreads<T extends StoreThread>(threads: readonly T[], settled: Readonly<Record<string, number>>): readonly T[] {
  const byId = new Map(threads.map((thread) => [thread.id, thread]));
  const rests = new Map<string, boolean>();
  const atRest = (thread: T): boolean => {
    const known = rests.get(thread.id);
    if (known !== undefined) return known;
    rests.set(thread.id, true); // A loop in the parents counts as at rest.
    const parent = thread.parentThreadId ? byId.get(thread.parentThreadId) : undefined;
    const value = sectionOf(thread, settled) === "settled" || (parent !== undefined && atRest(parent));
    rests.set(thread.id, value);
    return value;
  };
  return threads.map((thread) => (isWorking(thread) || atRest(thread) ? thread : { ...thread, status: "active" }));
}
