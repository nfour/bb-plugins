// When each thread last did work. BB moves a thread's `updatedAt` whenever it is opened (it then equals `lastReadAt`),
// so a quiet thread you just looked at would read "now". The backend keeps the time of each thread's last turn start
// or end; the page shows the newest real activity it knows.
// Import-free: the backend and the page both use it.

export const WORKED_CHANNEL = "threaded-worked";
export const MAX_WORKED = 5000;
/** How many threads one page call may look up in their event logs. */
export const MAX_WORKED_LOOKUPS = 400;
/** Recorded for a thread with no turn in its log, so it is not looked up again. */
export const NO_TURN = 0;

/** Thread id to when it last started or finished a turn. */
export type Worked = Record<string, number>;
export type WorkedChange = { id: string; at: number };
/** What the backend pushes: one thread's new time, or a batch of times it looked up. */
export type WorkedPush = WorkedChange | { times: Worked };

/** The times with a push applied; the same object when nothing is newer. */
export function applyWorkedPush(worked: Worked, push: WorkedPush): Worked {
  if (!("times" in push)) return applyWorked(worked, push);
  let next = worked;
  for (const [id, at] of Object.entries(push.times)) next = applyWorked(next, { id, at });
  return next;
}

const ID = /^thr_[a-z0-9]+$/;

export function readWorked(value: unknown): Worked {
  const out: Worked = {};
  if (typeof value !== "object" || value === null || Array.isArray(value)) return out;
  // Past the cap, the newest times are the ones kept.
  const valid = Object.entries(value).filter((entry): entry is [string, number] => ID.test(entry[0]) && typeof entry[1] === "number" && Number.isFinite(entry[1]) && entry[1] >= 0);
  if (valid.length > MAX_WORKED) valid.sort((a, b) => b[1] - a[1]).length = MAX_WORKED;
  for (const [id, at] of valid) out[id] = at;
  return out;
}

export function applyWorked(worked: Worked, change: WorkedChange): Worked {
  if ((worked[change.id] ?? -1) >= change.at) return worked;
  const next = { ...worked, [change.id]: change.at };
  // Over the cap, the oldest go, so a new turn is never the one dropped.
  return change.id in worked || Object.keys(worked).length < MAX_WORKED ? next : readWorked(next);
}

type Timed = { id: string; createdAt: number; updatedAt?: number; lastReadAt?: number | null; latestAttentionAt?: number; workedAt?: number };

/**
 * A thread's last real activity: its last turn, the last time it asked for you, or an update that was not you opening
 * it. Creation when nothing else is known.
 */
export function activityAt(thread: Timed): number {
  const touched = thread.updatedAt !== undefined && thread.updatedAt !== thread.lastReadAt ? thread.updatedAt : 0;
  return Math.max(thread.workedAt ?? 0, touched, thread.latestAttentionAt ?? 0, thread.createdAt);
}

/** The threads with each known turn time added. Unchanged threads keep their object; a copy is kept per bb object. */
export function markWorked<T extends { id: string; workedAt?: number }>(threads: readonly T[], worked: Worked, copies: WeakMap<T, T>): readonly T[] {
  let out: T[] | null = null;
  threads.forEach((thread, index) => {
    const at = worked[thread.id];
    if (at === undefined || at === NO_TURN) return;
    let copy = copies.get(thread);
    if (!copy || copy.workedAt !== at) {
      copy = { ...thread, workedAt: at };
      copies.set(thread, copy);
    }
    out ??= [...threads];
    out[index] = copy;
  });
  return out ?? threads;
}
