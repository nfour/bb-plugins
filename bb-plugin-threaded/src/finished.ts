// Finished: a thread whose turn ended after the reader last opened it. BB only marks a finished turn unread when the
// thread's notification level is "all", and child threads default to "input-only", so most of them never show it.
// The backend keeps when each turn ended; the page marks those threads as unread with the word Finished.
// Import-free: the backend and the page both use it.

export const FINISHED_CHANNEL = "threaded-finished";
export const MAX_FINISHED = 2000;
/** BB marks a thread read as the open view gets its last update, which can land just before the turn's end reaches us. */
export const READ_SLACK = 3000;

/** Thread id to when its turn ended. */
export type Finished = Record<string, number>;
export type FinishedChange = { kind: "set"; id: string; at: number } | { kind: "clear"; id: string };

export function readFinished(value: unknown): Finished {
  const out: Finished = {};
  if (typeof value !== "object" || value === null || Array.isArray(value)) return out;
  // Past the cap, the newest are the ones kept.
  const valid = Object.entries(value).filter((entry): entry is [string, number] => /^thr_[a-z0-9]+$/.test(entry[0]) && typeof entry[1] === "number" && Number.isFinite(entry[1]));
  if (valid.length > MAX_FINISHED) valid.sort((a, b) => b[1] - a[1]).length = MAX_FINISHED;
  for (const [id, at] of valid) out[id] = at;
  return out;
}

/** BB stamps a new thread read as its first turn is requested (0 to 15 ms after, measured on 28 threads). */
export const FIRST_READ_SLACK = 2000;

/**
 * Whether the reader has ever opened the thread themselves, as opposed to BB's own stamp. Judged against the first turn's
 * request, not the thread's creation: the request can come many seconds later, while a worktree is made.
 */
export const everOpened = (firstAskedAt: number, lastReadAt: number | null | undefined) => typeof lastReadAt === "number" && lastReadAt - firstAskedAt > FIRST_READ_SLACK;

/** Whether the reader opened the thread after its turn ended. */
export const seenSince = (finishedAt: number, lastReadAt: number | null | undefined) => typeof lastReadAt === "number" && lastReadAt >= finishedAt - READ_SLACK;

export function applyFinished(finished: Finished, change: FinishedChange): Finished {
  if (change.kind === "set") {
    if (finished[change.id] === change.at) return finished;
    const next = { ...finished, [change.id]: change.at };
    return change.id in finished || Object.keys(finished).length < MAX_FINISHED ? next : readFinished(next);
  }
  if (!(change.id in finished)) return finished;
  const next = { ...finished };
  delete next[change.id];
  return next;
}

type Markable = { id: string; isUnread?: boolean; status: string; indicator?: string; finished?: boolean };

/**
 * The threads with each unseen finished one marked unread. Unchanged threads keep their object, and a marked one keeps
 * the same copy while bb's object stays the same, so the store still wakes only the rows that changed.
 */
export function markFinished<T extends Markable>(threads: readonly T[], finished: Finished, copies: WeakMap<T, T>): readonly T[] {
  let out: T[] | null = null;
  threads.forEach((thread, index) => {
    if (!(thread.id in finished) || thread.isUnread || thread.status !== "idle") return;
    let copy = copies.get(thread);
    if (!copy) {
      copy = { ...thread, isUnread: true, finished: true, indicator: !thread.indicator || thread.indicator === "none" ? "unread-success" : thread.indicator } as T;
      copies.set(thread, copy);
    }
    out ??= [...threads];
    out[index] = copy;
  });
  return out ?? threads;
}
