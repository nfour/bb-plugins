// Notes when a thread's turn ends while no one has it open, and forgets it once the reader opens it on any device.
// Woken only by thread events and the page's calls: one short wait after a turn ends, no clock.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { applyFinished, FINISHED_CHANNEL, readFinished, seenSince, type Finished, type FinishedChange } from "./finished";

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
  const change = (next: FinishedChange) =>
    (writing = writing.then(async () => {
      const before = await load();
      const after = applyFinished(before, next);
      if (after === before) return;
      finished = after;
      await kv.set(KEY, after);
      bb.realtime.publish(FINISHED_CHANNEL, next);
    }));

  const lastRead = async (id: string) => {
    try {
      return (await bb.sdk.threads.get({ threadId: id })).lastReadAt;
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
      await change(seenSince(at, read) ? { kind: "clear", id } : { kind: "set", id, at });
    }, SETTLE_WAIT);
    timers.add(timer);
  };

  /** Drops the threads the reader has opened since, wherever they opened them. */
  let checking: Promise<void> | null = null;
  const recheck = () =>
    (checking ??= (async () => {
      try {
        const current = await load();
        for (const [id, at] of Object.entries(current)) {
          const read = await lastRead(id);
          if (read === undefined || seenSince(at, read)) await change({ kind: "clear", id });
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
  };
}
