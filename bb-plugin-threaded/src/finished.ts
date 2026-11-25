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
  let count = 0;
  for (const [id, at] of Object.entries(value)) {
    if (count >= MAX_FINISHED) break;
    if (/^thr_[a-z0-9]+$/.test(id) && typeof at === "number" && Number.isFinite(at)) {
      out[id] = at;
      count += 1;
    }
  }
  return out;
}

/** Whether the reader opened the thread after its turn ended. */
export const seenSince = (finishedAt: number, lastReadAt: number | null | undefined) => typeof lastReadAt === "number" && lastReadAt >= finishedAt - READ_SLACK;

export function applyFinished(finished: Finished, change: FinishedChange): Finished {
  if (change.kind === "set") return finished[change.id] === change.at ? finished : { ...finished, [change.id]: change.at };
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
