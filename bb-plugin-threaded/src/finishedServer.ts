// Notes when a thread's turn ends while no one has it open, and forgets it once the reader opens it on any device.
// Woken only by thread events and the page's calls: one short wait after a turn ends, no clock.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { applyFinished, everOpened, FINISHED_CHANNEL, MAX_FINISHED, readFinished, seenSince, type Finished, type FinishedChange } from "./finished";

const KEY = "finished";
/** Long enough for an open view to mark the thread read before it is counted as unseen. */
const SETTLE_WAIT = 3000;

export function createFinished(bb: BbPluginApi, enabled: () => Promise<boolean>) {
  const kv = bb.storage.kv;
  let finished: Finished | null = null;
  let disposed = false;
  let writing: Promise<unknown> = Promise.resolve();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  bb.onDispose(() => {
    disposed = true;
    timers.forEach(clearTimeout);
  });

  const load = async () => (finished ??= readFinished(await kv.get(KEY)));
  // One failed write must not stop the ones after it, and memory only takes what kv holds.
  const change = (next: FinishedChange) => {
    const work = async () => {
      const before = await load();
      const after = applyFinished(before, next);
      if (after === before) return;
      await kv.set(KEY, after);
      finished = after;
      bb.realtime.publish(FINISHED_CHANNEL, next);
    };
    const run = writing.then(work, work);
    writing = run.catch((error) => bb.log.warn(`Saving finished turns failed: ${String(error)}`));
    return writing;
  };

  /** When each thread's first turn was asked for; it never changes. */
  const firstAsked = new Map<string, number>();
  const firstAskedAt = async (id: string, createdAt: number) => {
    const known = firstAsked.get(id);
    if (known !== undefined) return known;
    const events = (await bb.sdk.threads.events.list({ threadId: id, order: "asc", limit: "1", types: ["client/turn/requested"] } as never)) as unknown as { createdAt?: unknown }[];
    const at = events[0]?.createdAt;
    if (typeof at !== "number") return createdAt;
    if (firstAsked.size >= MAX_FINISHED) firstAsked.clear();
    firstAsked.set(id, at);
    return at;
  };

  /** When the reader last opened the thread; null when they never have, undefined when bb could not say. */
  const lastRead = async (id: string) => {
    try {
      const thread = await bb.sdk.threads.get({ threadId: id });
      return everOpened(await firstAskedAt(id, thread.createdAt), thread.lastReadAt) ? thread.lastReadAt : null;
    } catch {
      return undefined;
    }
  };

  const ended = (id: string) => {
    const at = Date.now();
    const timer = setTimeout(async () => {
      timers.delete(timer);
      if (disposed || !(await enabled())) return;
      const read = await lastRead(id);
      if (read === undefined) return;
      // A thread you have never opened (a bot's scan, say) is not one you are waiting on: no Finished mark.
      if (read === null) return;
      await change(seenSince(at, read) ? { kind: "clear", id } : { kind: "set", id, at });
    }, SETTLE_WAIT);
    timers.add(timer);
  };

  /** Drops the threads the reader has opened since, wherever they opened them. */
  let checking: Promise<void> | null = null;
  const recheck = () =>
    (checking ??= (async () => {
      try {
        const entries = Object.entries(await load());
        // Four at a time, so a long list does not wait on each thread in turn.
        for (let from = 0; from < entries.length; from += 4) {
          const part = entries.slice(from, from + 4);
          const reads = await Promise.all(part.map(([id]) => lastRead(id)));
          for (const [index, [id, at]] of part.entries()) {
            const read = reads[index];
            // bb could not say: keep the mark. Deleted and archived threads are cleared by their own events.
            if (read !== undefined && (read === null || seenSince(at, read))) await change({ kind: "clear", id });
          }
        }
      } finally {
        checking = null;
      }
    })());

  bb.events.on("thread.idle", ({ thread }) => ended(thread.id));
  bb.events.on("thread.active", ({ thread }) => {
    if (finished && thread.id in finished) void change({ kind: "clear", id: thread.id });
  });
  for (const event of ["thread.deleted", "thread.archived"] as const) bb.events.on(event, ({ thread }) => void change({ kind: "clear", id: thread.id }));

  return {
    async list(): Promise<Finished> {
      if (!(await enabled())) return {};
      await recheck();
      return load();
    },
    seen: (id: string) => change({ kind: "clear", id }),
    /** Whether the reader has ever opened the thread, for the page's Finished While Away. */
    opened: async (id: string) => typeof (await lastRead(id)) === "number",
  };
}
