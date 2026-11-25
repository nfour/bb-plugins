// Keeps when each thread last started or finished a turn (`worked.ts`). Woken only by thread events and the page's
// calls; a thread it has never seen is looked up once in its event log. No clock.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { applyWorked, MAX_WORKED_LOOKUPS, NO_TURN, readWorked, WORKED_CHANNEL, type Worked } from "./worked";

const KEY = "worked";
/** How many looked-up times go out together. */
const LOOKUP_BATCH = 40;
const TURN_EVENTS = ["turn/started", "turn/completed", "client/turn/requested"];

export function createWorked(bb: BbPluginApi) {
  const kv = bb.storage.kv;
  let worked: Worked | null = null;
  let writing: Promise<unknown> = Promise.resolve();
  const load = async () => (worked ??= readWorked(await kv.get(KEY)));
  // One failed write must not stop the ones after it, and memory only takes what kv holds.
  const write = (update: (before: Worked) => Worked, publish: boolean, id?: string) => {
    const work = async () => {
      const before = await load();
      const after = update(before);
      if (after === before) return;
      await kv.set(KEY, after);
      worked = after;
      if (publish && id) bb.realtime.publish(WORKED_CHANNEL, { id, at: after[id] });
    };
    const run = writing.then(work, work);
    writing = run.catch((error) => bb.log.warn(`Saving turn times failed: ${String(error)}`));
    return writing;
  };

  const now = (id: string, publish: boolean) => void write((before) => applyWorked(before, { id, at: Date.now() }), publish, id);
  // A turn's start is already on the page as the thread's status; only its end moves the time the page sorts by.
  bb.events.on("thread.active", ({ thread }) => now(thread.id, false));
  bb.events.on("thread.idle", ({ thread }) => now(thread.id, true));
  for (const event of ["thread.deleted", "thread.archived"] as const) bb.events.on(event, ({ thread }) =>
    void write((before) => {
      if (!(thread.id in before)) return before;
      const next = { ...before };
      delete next[thread.id];
      return next;
    }, false),
  );

  const lastTurn = async (id: string): Promise<number | null> => {
    try {
      const events = (await bb.sdk.threads.events.list({ threadId: id, order: "desc", limit: "1", types: TURN_EVENTS } as never)) as unknown as { createdAt?: unknown }[];
      const at = events[0]?.createdAt;
      return typeof at === "number" && Number.isFinite(at) ? at : NO_TURN;
    } catch {
      return null;
    }
  };

  // Threads never seen before are looked up in the background, a few at a time, and pushed in batches, so the page
  // gets the known times at once and no batch wakes every row.
  const queued = new Set<string>();
  let looking = false;
  const lookUp = async () => {
    if (looking) return;
    looking = true;
    try {
      let batch: Worked = {};
      const flush = async () => {
        const found = batch;
        batch = {};
        if (Object.keys(found).length === 0) return;
        await write((before) => readWorked({ ...found, ...before }), false);
        bb.realtime.publish(WORKED_CHANNEL, { times: found });
      };
      while (queued.size > 0) {
        const part = [...queued].slice(0, 4);
        const times = await Promise.all(part.map(lastTurn));
        part.forEach((id, index) => {
          queued.delete(id);
          const time = times[index];
          if (time !== null && time !== undefined) batch[id] = time;
        });
        if (Object.keys(batch).length >= LOOKUP_BATCH) await flush();
      }
      await flush();
    } finally {
      looking = false;
    }
  };

  return {
    /** The known times now; threads never seen before are looked up after, and pushed as they are found. */
    async list(ids: readonly string[]): Promise<Worked> {
      const known = await load();
      for (const id of ids) if (!(id in known) && queued.size < MAX_WORKED_LOOKUPS * 4) queued.add(id);
      void lookUp().catch((error) => bb.log.warn(`Looking up turn times failed: ${String(error)}`));
      return known;
    },
  };
}
