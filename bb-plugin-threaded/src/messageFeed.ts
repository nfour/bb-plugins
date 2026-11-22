// Keeps one thread's card messages current. Pure apart from timers, and it has none unless a change is waiting.

export type FeedTimes = {
  /** First read, so sliding across rows reads nothing. */
  first: number;
  /** Quiet time after a change before reading. */
  wait: number;
  /** The longest a stream of changes can put a read off. */
  most: number;
  /** One more read after a burst: bb can move a thread's time just before the event it stands for is readable. */
  settle: number;
};

export type Feed<T> = {
  get: () => T | undefined;
  subscribe: (listener: () => void) => () => void;
  /** The thread changed, or a reader just arrived. */
  poke: () => void;
};

export function createFeed<T>(read: () => Promise<T>, times: FeedTimes, same: (a: T, b: T) => boolean, initial?: T): Feed<T> {
  let value = initial;
  let loaded = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let oldest: number | null = null;
  let reading = false;
  let dirty = false;
  let settleDue = false;
  let retried = false;
  const listeners = new Set<() => void>();

  const cancel = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const schedule = (delay: number) => {
    cancel();
    timer = setTimeout(run, delay);
  };
  const after = (failed: boolean) => {
    reading = false;
    if (listeners.size === 0) {
      dirty = false;
      settleDue = false;
      return;
    }
    if (dirty) {
      dirty = false;
      settleDue = true;
      schedule(times.wait);
    } else if (failed && !retried) {
      retried = true;
      settleDue = false;
      schedule(times.settle);
    } else if (settleDue) {
      settleDue = false;
      schedule(times.settle);
    }
  };
  function run() {
    timer = null;
    oldest = null;
    if (reading) {
      dirty = true;
      return;
    }
    reading = true;
    read().then(
      (next) => {
        loaded = true;
        retried = false;
        if (value === undefined || !same(value, next)) {
          value = next;
          listeners.forEach((listener) => listener());
        }
        after(false);
      },
      () => after(true),
    );
  }

  return {
    get: () => value,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size > 0) return;
        cancel();
        oldest = null;
        settleDue = false;
      };
    },
    poke: () => {
      if (listeners.size === 0) return;
      if (!loaded && !reading) {
        if (timer === null) schedule(times.first);
        return;
      }
      settleDue = true;
      if (reading) {
        dirty = true;
        return;
      }
      const now = Date.now();
      oldest ??= now;
      const delay = Math.max(0, Math.min(times.wait, oldest + times.most - now));
      schedule(delay);
    },
  };
}
