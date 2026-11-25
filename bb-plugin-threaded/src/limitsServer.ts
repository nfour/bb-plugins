// Which threads a provider limit stopped, kept from bb's events, and their scheduled Continue. No clock: only events wake it.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { continueTime, LIMIT_EVENT_TYPES, limitFromEvents, type LimitEvent } from "./limits";
import { LIMITS_CHANNEL, type LimitChange, type ThreadLimit } from "./shared";

const SCAN_PAGE = 100;
const SCAN_AT_ONCE = 4;
const isFailed = (state: string) => state === "failed_exhausted" || state === "failed_retrying";

export function createLimits(bb: BbPluginApi) {
  const limits = new Map<string, ThreadLimit>();
  const reading = new Map<string, boolean>();
  const locks = new Map<string, Promise<unknown>>();
  let disposed = false;
  bb.onDispose(() => {
    disposed = true;
  });

  const queued = async (threadId: string) => {
    const queue = await bb.sdk.threads.queuedMessages.list({ threadId });
    return {
      own: queue.find((entry) => entry.originPluginId === bb.pluginId && entry.sendAt !== null && entry.content.length === 1 && entry.content[0]?.type === "text" && entry.content[0].text === "Continue"),
      retry: queue.find((entry) => entry.payload.kind === "retry"),
    };
  };

  const read = async (threadId: string): Promise<ThreadLimit | null> => {
    const thread = await bb.sdk.threads.get({ threadId });
    if (thread.archivedAt !== null || thread.deletedAt !== null) return null;
    const { own, retry } = await queued(threadId);
    if (thread.status !== "error" && !own && !retry) return null;
    const events = await bb.sdk.threads.events.list({ threadId, order: "desc", limit: "100", types: [...LIMIT_EVENT_TYPES] });
    const limit = limitFromEvents(events as unknown as LimitEvent[]);
    if (!limit && !own) return null;
    return {
      message: limit?.message ?? "Continue scheduled after the provider limit resets",
      resetsAt: limit?.resetsAt ?? null,
      continueAt: own?.sendAt ?? null,
      continueId: own?.id ?? null,
      failed: own ? isFailed(own.state) : false,
      retrying: Boolean(retry),
    };
  };

  const store = (id: string, next: ThreadLimit | null) => {
    if (JSON.stringify(limits.get(id) ?? null) === JSON.stringify(next)) return;
    if (next) limits.set(id, next);
    else limits.delete(id);
    bb.realtime.publish(LIMITS_CHANNEL, { id, limit: next } satisfies LimitChange);
  };

  /** One read per thread at a time; events during it ask for one more. A failed read keeps what is known. */
  const refresh = async (id: string) => {
    if (disposed) return;
    if (reading.has(id)) {
      reading.set(id, true);
      return;
    }
    try {
      do {
        reading.set(id, false);
        try {
          store(id, await read(id));
        } catch (error) {
          bb.log.warn(`Limit read failed: ${error instanceof Error ? error.message : String(error)}`);
        }
      } while (reading.get(id) && !disposed);
    } finally {
      reading.delete(id);
    }
  };

  const known = ({ thread }: { thread: { id: string } }) => {
    if (limits.has(thread.id)) void refresh(thread.id);
  };
  // A turn that finished well means the limit is over: a Continue still waiting would start a turn no one asked for.
  const afterTurn = (id: string) =>
    locked(id, async () => {
      const thread = await bb.sdk.threads.get({ threadId: id });
      if (thread.status === "error") return;
      const [last] = (await bb.sdk.threads.events.list({ threadId: id, order: "desc", limit: "1", types: ["turn/completed"] } as never)) as unknown as { data?: { status?: unknown } }[];
      if (!last || last.data?.status === "failed") return;
      const { own } = await queued(id);
      if (own && own.state !== "claimed") await bb.sdk.threads.queuedMessages.delete({ threadId: id, queuedMessageId: own.id });
    }).catch((error) => bb.log.warn(`Cancelling a scheduled Continue failed: ${error instanceof Error ? error.message : String(error)}`));
  bb.events.on("thread.failed", ({ thread }) => void refresh(thread.id));
  bb.events.on("thread.active", known);
  bb.events.on("thread.idle", ({ thread }) => {
    if (!limits.get(thread.id)?.continueId) return known({ thread });
    void afterTurn(thread.id).finally(() => refresh(thread.id));
  });
  for (const event of ["thread.deleted", "thread.archived"] as const) bb.events.on(event, ({ thread }) => store(thread.id, null));
  for (const event of ["message.queued", "message.dispatched", "message.cancelled"] as const) {
    bb.events.on(event, ({ entry }) => {
      if (entry.originPluginId === bb.pluginId || (entry.payload.kind === "retry" && limits.has(entry.threadId))) void refresh(entry.threadId);
    });
  }

  /** Once at start: threads stopped before this backend came up. */
  const scan = async () => {
    const stopped: string[] = [];
    for (let offset = 0; !disposed; offset += SCAN_PAGE) {
      const page = await bb.sdk.threads.list({ archived: false, limit: SCAN_PAGE, offset });
      for (const thread of page) if (thread.status === "error") stopped.push(thread.id);
      if (page.length < SCAN_PAGE) break;
    }
    const next = () => stopped.pop();
    await Promise.all(
      Array.from({ length: SCAN_AT_ONCE }, async () => {
        for (let id = next(); id && !disposed; id = next()) await refresh(id);
      }),
    );
  };
  void scan().catch((error) => bb.log.warn(`Limit scan failed: ${error instanceof Error ? error.message : String(error)}`));

  const locked = async <T>(id: string, work: () => Promise<T>): Promise<T> => {
    const previous = locks.get(id);
    const run = (async () => {
      await previous?.catch(() => undefined);
      return work();
    })();
    locks.set(id, run);
    try {
      return await run;
    } finally {
      if (locks.get(id) === run) locks.delete(id);
    }
  };

  return {
    all: () => Object.fromEntries(limits),
    schedule: (id: string, at: number | null) =>
      locked(id, async () => {
        const limit = await read(id);
        if (!limit) throw new Error("This thread is no longer stopped by a provider limit");
        // bb already resends the failed turn: a Continue on top would start a second one.
        if (limit.continueId || limit.retrying) return store(id, limit);
        const now = Date.now();
        const sendAt = at ?? (limit.resetsAt === null ? null : continueTime(limit.resetsAt, now));
        if (sendAt === null) throw new Error("Choose a time: the provider did not report its reset");
        if (sendAt <= now) throw new Error("Choose a future time");
        if (limit.resetsAt !== null && sendAt < limit.resetsAt) throw new Error("Choose a time after the limit resets");
        const result = await bb.sdk.threads.send({
          threadId: id,
          input: [{ type: "text", text: "Continue", mentions: [] }],
          mode: "queue-if-active",
          sendAt,
          originPluginId: bb.pluginId,
        });
        if (result.delivery !== "queued") throw new Error("bb did not queue the scheduled message");
        store(id, { ...limit, continueAt: sendAt, continueId: result.queuedMessage.id, failed: false });
      }),
    cancel: (id: string) =>
      locked(id, async () => {
        const { own } = await queued(id);
        if (!own) return store(id, await read(id));
        if (own.state === "claimed") throw new Error("The scheduled Continue is already being sent");
        await bb.sdk.threads.queuedMessages.delete({ threadId: id, queuedMessageId: own.id });
        store(id, await read(id));
      }),
  };
}
