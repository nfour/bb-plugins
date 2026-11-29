// bb-plugin-threaded — backend entry. Owns the settings and the saved state (key-value rows, synced across
// devices), and tells other windows what changed. Between calls it holds only the notifications socket and the
// scheduled auto-settle and Auto Collapse passes.
import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";

import { readEffects, type Effect } from "./src/drop";
import { homedir } from "node:os";
import { join } from "node:path";

import { ICON_PATHS, iconMime } from "./src/icons";
import { createClean } from "./src/cleanServer";
import { createLimits } from "./src/limitsServer";
import { createPorts } from "./src/portsServer";
import { planImport, type ImportPlan, type SidebarRow } from "./src/importer";
import { queuedMessagesOf, collectMessages, fullTextOf, readWork, messageSeqAt } from "./src/hoverWork";
import { decideAutoFolds } from "./src/autoFold";
import { addNotice, NOTICES_CHANNEL, readNoticeChunk, readNoticeHead, readNoticeSignal, type Notice, type NoticeChange, type NoticeHead } from "./src/notices";
import { decidePolicy, readPullRequest, type PolicyPullRequest, type PolicyRules, type PolicyThread } from "./src/policy";
import { readFiled, readFolderList, readPins, mergeFold, expandParent, mergeSettled, mergeSuper, readFolds, readOrder, readProjects, readSectionConfig, readSettled } from "./src/saved";
import { empty, nothing, record, schema, trusted } from "./src/schema";
import { createFinished } from "./src/finishedServer";
import { createWorked } from "./src/workedServer";
import { MAX_WORKED_LOOKUPS, type Worked } from "./src/worked";
import type { Finished } from "./src/finished";
import { BUSY_STATUSES, type ThreadMessage, MAX_WORK_ENVIRONMENTS, type ThreadWork, readBoolean as settingOn, readNumber as settingNumber, STRING_KEYS, isTextValue, type TextKey } from "./src/shared";
import { readDetails } from "./src/hoverInfo";
import { MAX_FILED, isFolderId, type FolderId, BOOLEAN_KEYS, CHOICE_KEYS, CHANNEL, NUMBER_KEYS, SETTINGS, MAX_PINS, MAX_SEND_LENGTH, readSendAttachments, MAX_SUPER_PINS, isColor, isPinnedSpot, isFoldKey, isId, type BooleanKey, type Change, type ChoiceKey, type NumberKey, type SavedState, type SectionConfig, type ThreadLimit, type RowPort, type ThreadDetails } from "./src/shared";

const foldInput = schema((value) => {
  const { key, on } = record(value);
  if (!isFoldKey(key) || typeof on !== "boolean") throw new Error("Expected a fold key and a boolean");
  return { key, on };
});

const toggleInput = schema((value) => {
  const { id, on } = record(value);
  if (!isId(id) || typeof on !== "boolean") throw new Error("Expected a thread id and a boolean");
  return { id, on };
});

const idInput = schema((value) => {
  const { id } = record(value);
  if (!isId(id)) throw new Error("Expected a thread id");
  return { id };
});

const idsInput = schema((value) => {
  const { ids } = record(value);
  if (!Array.isArray(ids)) throw new Error("Expected thread ids");
  return { ids: ids.filter(isId).slice(0, MAX_WORKED_LOOKUPS * 4) as string[] };
});

const sectionsInput = schema((value) => {
  const { projectId, value: config } = record(value);
  if (!isId(projectId)) throw new Error("Expected a project id");
  if (config === null) return { projectId, value: null as SectionConfig | null };
  const read = readSectionConfig(config);
  if (!read) throw new Error("Expected a section config or null");
  return { projectId, value: read as SectionConfig | null };
});

const foldersInput = schema((value) => {
  const { projectId, folders } = record(value);
  if (!isId(projectId)) throw new Error("Expected a project id");
  if (!Array.isArray(folders)) throw new Error("Expected a list of folders");
  return { projectId, folders: readFolderList(folders) };
});

const fileInput = schema((value) => {
  const { id, folder } = record(value);
  if (!isId(id)) throw new Error("Expected a thread id");
  if (folder !== null && !isFolderId(folder)) throw new Error("Expected a folder id or null");
  return { id, folder: folder as FolderId | null };
});

const numberInput = schema((value) => {
  const { key, value: number } = record(value);
  if (!NUMBER_KEYS.includes(key as NumberKey) || typeof number !== "number" || !Number.isFinite(number)) throw new Error("Expected a number setting");
  return { key: key as NumberKey, value: number };
});

const settingInput = schema((value) => {
  const { key, value: on } = record(value);
  if (!BOOLEAN_KEYS.includes(key as BooleanKey) || typeof on !== "boolean") throw new Error("Expected a switch setting");
  return { key: key as BooleanKey, value: on };
});

const choiceInput = schema((value) => {
  const { key, value: choice } = record(value);
  if (!CHOICE_KEYS.includes(key as ChoiceKey) || typeof choice !== "string" || !SETTINGS[key as ChoiceKey].options.includes(choice)) throw new Error("Expected a choice setting");
  return { key: key as ChoiceKey, value: choice as string };
});

const textInput = schema((value) => {
  const { key, value: text } = record(value);
  if (!STRING_KEYS.includes(key as TextKey) || !isTextValue(key as TextKey, text)) throw new Error("Expected a colour or a font name");
  return { key: key as TextKey, value: text };
});

const MAX_TURNS_COUNTED = 500;
const MAX_TURN_COUNTS = 500;
const MESSAGE_EVENTS = ["item/completed", "client/turn/requested", "system/interaction/lifecycle", "provider/error", "system/error", "system/thread/interrupted"];
const TURNS_PAGE = 100;
/** How far back a notification looks for its message. */
const NOTICE_SEQ_PAGES = 30;
/** A long tool run can hide the last messages; a few pages per message asked for is far enough for a preview. */
const REPLY_PAGES = 3;
const MAX_REPLY_PAGES = 8;
const WORK_TIMEOUT = 8000;

const stopInput = schema((value) => {
  const { id } = record(value);
  if (!isId(id)) throw new Error("Expected a thread id");
  return { id };
});

const sendInput = schema((value) => {
  const { id, text, attachments } = record(value);
  if (!isId(id)) throw new Error("Expected a thread id");
  const files = readSendAttachments(attachments);
  if (typeof text !== "string" || text.length > MAX_SEND_LENGTH || (!text.trim() && files.length === 0)) throw new Error("Expected a message");
  return { id, text: text.trim(), attachments: files };
});

const pinsInput = schema((value) => {
  const { value: pins } = record(value);
  if (!Array.isArray(pins) || pins.length > MAX_PINS || !pins.every(isPinnedSpot)) throw new Error("Expected kept cards");
  return { value: readPins(pins) };
});

const messageInput = schema((value) => {
  const { id, seq } = record(value);
  if (!isId(id)) throw new Error("Expected a thread id");
  if (typeof seq !== "number" || !Number.isSafeInteger(seq) || seq < 0) throw new Error("Expected a message");
  return { id, seq };
});

const messagesInput = schema((value) => {
  const { id, limit } = record(value);
  if (!isId(id)) throw new Error("Expected a thread id");
  const { min, max } = SETTINGS.hoverMessages;
  if (typeof limit !== "number" || !Number.isInteger(limit) || limit < min || limit > max) throw new Error("Expected a message count");
  return { id, limit };
});
const detailsInput = schema((value) => {
  const { id } = record(value);
  if (!isId(id)) throw new Error("Expected a thread id");
  return { id };
});

const workInput = schema((value) => {
  const { id, environmentId, environmentIds } = record(value);
  if (!isId(id)) throw new Error("Expected a thread id");
  if (environmentId !== null && !isId(environmentId)) throw new Error("Expected an environment id");
  if (!Array.isArray(environmentIds) || environmentIds.length > MAX_WORK_ENVIRONMENTS || !environmentIds.every(isId)) throw new Error("Expected environment ids");
  return { id, environmentId, environmentIds: environmentIds as string[] };
});

const moveInput = schema((value) => ({ effects: readEffects(record(value).effects) }));

const omitInput = schema((value) => {
  const { projectId, on } = record(value);
  if (!isId(projectId) || typeof on !== "boolean") throw new Error("Expected a project id and a boolean");
  return { projectId, on };
});

const colorInput = schema((value) => {
  const { projectId, color } = record(value);
  if (!isId(projectId) || (color !== null && !isColor(color))) throw new Error("Expected a project id and a colour or null");
  return { projectId, color: color as string | null };
});

const renameInput = schema((value) => {
  const { projectId, name } = record(value);
  if (!isId(projectId) || typeof name !== "string" || !name.trim() || name.length > 200) throw new Error("Expected a project id and a name");
  return { projectId, name: name.trim() };
});

const removeInput = schema((value) => {
  const { projectId, confirmation } = record(value);
  if (!isId(projectId) || typeof confirmation !== "string") throw new Error("Expected a project id and its name");
  return { projectId, confirmation };
});

const limitInput = schema((value) => {
  const { id, at } = record(value);
  if (!isId(id) || !(at === null || (typeof at === "number" && Number.isFinite(at)))) throw new Error("Expected a thread id and a time");
  return { id, at: at as number | null };
});

const limitIdInput = schema((value) => {
  const { id } = record(value);
  if (!isId(id)) throw new Error("Expected a thread id");
  return { id };
});

const portInput = schema((value) => {
  const { id, port } = record(value);
  if (!isId(id) || !Number.isInteger(port)) throw new Error("Expected a thread id and a port");
  return { id, port: port as number };
});

export type ImportPreview = { available: boolean; done: boolean; settled: number; ordered: number; skipped: number };

const resetInput = schema<{ keys?: string[] }>((value) => {
  const { keys } = record(value);
  if (keys === undefined) return {};
  if (!Array.isArray(keys) || keys.length > Object.keys(SETTINGS).length || keys.some((key) => typeof key !== "string" || !Object.hasOwn(SETTINGS, key))) throw new Error("Unknown setting");
  return { keys: keys as string[] };
});

export const rpcContract = defineRpcContract({
  state: { input: empty, output: trusted<SavedState & { limits: Record<string, ThreadLimit>; ports: Record<string, RowPort[]> }>() },
  ports_refresh: { input: empty, output: nothing },
  port_stop: { input: portInput, output: nothing },
  limit_continue: { input: limitInput, output: nothing },
  limit_cancel: { input: limitIdInput, output: nothing },
  fold: { input: foldInput, output: nothing },
  super_pin: { input: toggleInput, output: nothing },
  settle: { input: toggleInput, output: nothing },
  sections: { input: sectionsInput, output: nothing },
  folders: { input: foldersInput, output: nothing },
  file: { input: fileInput, output: nothing },
  set_setting: { input: settingInput, output: nothing },
  set_choice: { input: choiceInput, output: nothing },
  set_number: { input: numberInput, output: nothing },
  set_text: { input: textInput, output: nothing },
  notices_head: { input: empty, output: trusted<NoticeHead & { open: boolean }>() },
  notices_open: {
    input: schema<{ open: boolean }>((value) => {
      const { open } = record(value);
      if (typeof open !== "boolean") throw new Error("Bad open state");
      return { open };
    }),
    output: nothing,
  },
  notices_chunk: {
    input: schema<{ chunk: number }>((value) => {
      const { chunk } = record(value);
      if (typeof chunk !== "number" || !Number.isInteger(chunk) || chunk < 0) throw new Error("Bad chunk");
      return { chunk };
    }),
    output: trusted<Notice[]>(),
  },
  notices_seen: { input: empty, output: nothing },
  finished_list: { input: empty, output: trusted<Finished>() },
  worked_list: { input: idsInput, output: trusted<Worked>() },
  finished_seen: { input: idInput, output: nothing },
  finished_opened: { input: idInput, output: trusted<boolean>() },
  notice_seq: {
    input: schema<{ threadId: string; at: number }>((value) => {
      const { threadId, at } = record(value);
      if (!isId(threadId) || typeof at !== "number" || !Number.isFinite(at)) throw new Error("Bad notification");
      return { threadId, at };
    }),
    output: trusted<number | null>(),
  },
  thread_details: { input: detailsInput, output: trusted<ThreadDetails>() },
  thread_work: { input: workInput, output: trusted<ThreadWork>() },
  thread_messages: { input: messagesInput, output: trusted<ThreadMessage[]>() },
  thread_message: { input: messageInput, output: trusted<string | null>() },
  thread_send: { input: sendInput, output: nothing },
  thread_stop: { input: stopInput, output: nothing },
  pins: { input: pinsInput, output: nothing },
  move: { input: moveInput, output: nothing },
  omit: { input: omitInput, output: nothing },
  project_color: { input: colorInput, output: nothing },
  project_rename: { input: renameInput, output: nothing },
  project_remove: { input: removeInput, output: nothing },
  auto_settle: { input: empty, output: nothing },
  import_preview: { input: empty, output: trusted<ImportPreview>() },
  import_apply: { input: empty, output: trusted<ImportPreview>() },
  reset: { input: resetInput, output: nothing },
});

const ORDER_PREFIX = "order:";
const NOTICE_HEAD = "notices:head";
const NOTICES_OPEN = "noticesOpen";
const NOTICE_PREFIX = "notices:";
const NOTICE_RETRY = 1000;
const NOTICE_RETRY_MOST = 30_000;
const PR_PLUGIN = "bb--github-pr-status";
const PR_BATCH = 200;
const PR_TIMEOUT = 60_000;
const THREAD_PAGE = 500;
const MAX_KEPT = 5000;
// bb calls only `.parse` on this (checked on 0.50.1); its type asks for a zod schema, which this backend does not carry.
const anyRows = { parse: (value: unknown) => record(value) } as never;

const readKept = readSettled;
function keptWith(kept: Record<string, number>, id: string, at: number | null) {
  const next = { ...kept };
  if (at === null) delete next[id];
  else next[id] = at;
  const entries = Object.entries(next);
  return entries.length <= MAX_KEPT ? next : Object.fromEntries(entries.sort((a, b) => b[1] - a[1]).slice(0, MAX_KEPT));
}

// Split so the build does not read a utility word here.
const LISTED = "vis" + "ible";

/** The rules run this long after the activity that asked for them, and at most once per gap. */
const RULES_WAIT_MS = 30_000;
const RULES_GAP_MS = 10 * 60_000;

/** How long a bb call made while saving may take. */
const BB_CALL_WAIT = 15_000;

export default async function plugin(bb: BbPluginApi) {
  // What each thread's turn count stood at, so a refresh reads only the turns since.
  const turnCounts = new Map<string, { seq: string; counted: number; more: boolean }>();
  // The ranges are ours, not part of BB's definition.
  const definitions = Object.fromEntries(
    Object.entries(SETTINGS).map(([key, { min: _min, max: _max, short: _short, hint: _hint, unit: _unit, ...definition }]: [string, Record<string, unknown>]) => [key, definition]),
  );
  const settings = bb.settings.define(definitions as unknown as typeof SETTINGS);
  const { kv } = bb.storage;

  // One write at a time: a read-merge-write of a key must not interleave with another.
  let writes: Promise<unknown> = Promise.resolve();
  function serial<T>(work: () => Promise<T>): Promise<T> {
    const run = writes.then(work, work);
    writes = run.catch(() => undefined);
    return run;
  }
  const publish = (change: Change) => bb.realtime.publish(CHANNEL, change);
  const limits = createLimits(bb);
  const finished = createFinished(bb, async () => (await settings.get() as Record<string, unknown>).finishedUnread !== false);
  const worked = createWorked(bb);
  const ports = createPorts(bb, async () => (await settings.get() as Record<string, unknown>).showPorts !== false);

  // A thread that is gone takes its saved fold, Super Pin and settle with it, so they never fill the limits.
  for (const event of ["thread.deleted", "thread.archived"] as const)
    bb.events.on(event, ({ thread }) => {
      const id = thread.id;
      void serial(async () => {
        const folds = readFolds(await kv.get("folds"));
        const key = `t:${id}`;
        if (folds.includes(key)) {
          await kv.set("folds", mergeFold(folds, key, false));
          publish({ kind: "fold", key, on: false });
        }
        const ids = readOrder(await kv.get("super"));
        const next = mergeSuper(ids, id, false);
        if (next !== ids) {
          await kv.set("super", next);
          publish({ kind: "super", ids: [...next] });
        }
        const settled = readSettled(await kv.get("settled"));
        if (settled[id] !== undefined) {
          await kv.set("settled", mergeSettled(settled, id, null));
          publish({ kind: "settle", id, at: null });
        }
        const filed = readFiled(await kv.get("filed"));
        if (filed[id]) await file(id, null);
      }).catch((error) => bb.log.warn(`Forgetting a removed thread failed: ${String(error)}`));
    });

  bb.events.on("thread.created", ({ thread }) => {
    const parentId = thread.parentThreadId;
    if (!parentId) return;
    void serial(async () => {
      if (((await settings.get()) as Record<string, unknown>).expandOnChild === false) return;
      const folds = readFolds(await kv.get("folds"));
      const next = expandParent(folds, parentId);
      if (next === folds) return;
      await kv.set("folds", next);
      publish({ kind: "fold", key: `t:${parentId}`, on: true });
    }).catch(() => undefined);
  });

  const clean = createClean(bb, ports, {
    enabled: async () => ((await settings.get()) as Record<string, unknown>).cleanOnSettle === true,
    settled: async () => readSettled(await kv.get("settled")),
  });

  const settle = async (id: string, on: boolean) => {
    const settled = readSettled(await kv.get("settled"));
    // Settling a thread that woke refreshes its time, so it rests again.
    if (!on && settled[id] === undefined) return;
    const at = on ? Date.now() : null;
    await kv.set("settled", mergeSettled(settled, id, at));
    // Told as soon as it is saved, so a later write that fails cannot leave other windows behind.
    publish({ kind: "settle", id, at });
    // By hand: a rule no longer owns it, and one that would settle it again waits for something newer.
    const auto = readOrder(await kv.get("auto"));
    if (auto.includes(id)) await kv.set("auto", auto.filter((item) => item !== id));
    await kv.set("kept", keptWith(readKept(await kv.get("kept")), id, on ? null : Date.now()));
    if (on) {
      const ids = readOrder(await kv.get("super"));
      const next = mergeSuper(ids, id, false);
      if (next !== ids) await kv.set("super", next);
    }
    // Only here: rules and the import write `settled` themselves, and neither may close anything.
    if (on) clean.after(id);
  };

  /** Files a thread in a folder of its project, or takes it out with null. Inside the write queue. */
  const file = async (id: string, folder: FolderId | null) => {
    const filed = readFiled(await kv.get("filed"));
    if ((filed[id] ?? null) === folder) return;
    if (folder) filed[id] = folder;
    else delete filed[id];
    const entries = Object.entries(filed);
    // The cap keeps the newest choices: entries are in the order they were made.
    if (entries.length > MAX_FILED) {
      delete filed[id];
      const kept = Object.fromEntries(entries.filter(([key]) => key !== id).slice(-(MAX_FILED - 1)));
      if (folder) kept[id] = folder;
      await kv.set("filed", kept);
    } else await kv.set("filed", filed);
    publish({ kind: "file", id, folder });
  };

  /** A bb call inside the write queue gives up after a while, so one that hangs cannot hold every later save back. */
  const bounded = <T,>(call: Promise<T>): Promise<T> =>
    Promise.race([call, new Promise<never>((_, reject) => setTimeout(() => reject(new Error("bb did not answer in time")), BB_CALL_WAIT))]);
  const perform = async (effect: Effect) => {
    switch (effect.do) {
      case "super":
        await kv.set("super", effect.ids.slice(0, MAX_SUPER_PINS));
        publish({ kind: "super", ids: effect.ids.slice(0, MAX_SUPER_PINS) });
        return;
      case "order":
        if (effect.ids.length > 0) await kv.set(ORDER_PREFIX + effect.projectId, effect.ids);
        else await kv.delete(ORDER_PREFIX + effect.projectId);
        publish({ kind: "order", projectId: effect.projectId, ids: effect.ids });
        return;
      case "projects": {
        const projects = readProjects(await kv.get("projects"));
        await kv.set("projects", { ...projects, order: effect.ids });
        publish({ kind: "projectOrder", ids: effect.ids });
        return;
      }
      case "settle":
        return settle(effect.id, effect.on);
      case "pin":
        await bounded(effect.on ? bb.sdk.threads.pin({ threadId: effect.id }) : bb.sdk.threads.unpin({ threadId: effect.id }));
        return;
      case "pinOrder":
        await bounded(bb.sdk.threads.reorderPinned({ threadId: effect.id, previousThreadId: effect.previous, nextThreadId: effect.next }));
        return;
      case "parent":
        await bounded(bb.sdk.threads.update({ threadId: effect.id, parentThreadId: effect.parent }));
        return;
      case "file":
        return file(effect.id, effect.folder);
    }
  };

  const rulesNow = async (): Promise<PolicyRules> => {
    const values = (await settings.get()) as Record<string, unknown>;
    return { onMerge: settingOn(values, "autoSettleMerged"), afterDays: settingOn(values, "autoSettleQuiet") ? settingNumber(values, "autoSettleDays") : null };
  };

  /** Saved folds whose section or folder is gone. Runs inside `serial`. */
  const forgetFolds = async (keys: readonly string[]) => {
    const folds = readFolds(await kv.get("folds"));
    const left = keys.filter((key) => folds.includes(key));
    if (left.length === 0) return;
    await kv.set("folds", folds.filter((key) => !left.includes(key)));
    for (const key of left) publish({ kind: "fold", key, on: false });
  };

  const liveThreads = async (): Promise<(PolicyThread & { projectId: string; listed: boolean })[]> => {
    const rows: (PolicyThread & { projectId: string; listed: boolean })[] = [];
    for (let offset = 0; ; offset += THREAD_PAGE) {
      const page = await bb.sdk.threads.list({ archived: false, limit: THREAD_PAGE, offset });
      for (const thread of page) {
        if (thread.archivedAt !== null || thread.deletedAt !== null) continue;
        const { activity } = thread;
        rows.push({
          id: thread.id,
          projectId: thread.projectId,
          listed: thread.visibility === LISTED,
          parentThreadId: thread.parentThreadId,
          isPinned: thread.pinnedAt !== null,
          live:
            BUSY_STATUSES.has(thread.status) ||
            thread.hasPendingInteraction ||
            thread.queuedWork !== "none" ||
            activity.activeWorkflowCount + activity.activeBackgroundAgentCount + activity.activeBackgroundCommandCount + activity.activePlanModeCount > 0,
          createdAt: thread.createdAt,
          updatedAt: thread.updatedAt,
          latestAttentionAt: thread.latestAttentionAt,
          environmentId: thread.environmentId,
        });
      }
      if (page.length < THREAD_PAGE) return rows;
    }
  };

  /** A failed lookup leaves its rows out, which reads as unknown: those threads stay where they are. */
  const pullRequestsFor = async (threads: readonly PolicyThread[]) => {
    const found = new Map<string, PolicyPullRequest>();
    const keys = [...new Set(threads.flatMap((thread) => (thread.environmentId ? [thread.environmentId] : [])))];
    for (let start = 0; start < keys.length; start += PR_BATCH) {
      const batch = keys.slice(start, start + PR_BATCH);
      try {
        const rows = await bb.sdk.plugins.callRpc<Record<string, unknown>>({ pluginId: PR_PLUGIN, method: "pullRequests", input: { keys: batch }, outputSchema: anyRows, signal: AbortSignal.timeout(PR_TIMEOUT) });
        for (const key of batch) found.set(key, readPullRequest(rows[key]));
      } catch (error) {
        bb.log.warn(`Pull request lookup failed; those threads keep their place: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    return found;
  };

  /** BB Sidebar's database, opened read-only and closed again. Null when it is not there. */
  const readSidebar = async (): Promise<{ rows: SidebarRow[]; orderedIds: string[] } | null> => {
    const path = join(process.env.BB_DATA_DIR ?? join(homedir(), ".bb"), "plugins", "bb-sidebar", "data.db");
    try {
      const { DatabaseSync } = await import("node:sqlite");
      const db = new DatabaseSync(path, { readOnly: true });
      try {
        const rows = db.prepare("SELECT thread_id, settled_at, settled_override FROM thread_lifecycle").all() as { thread_id: string; settled_at: number | null; settled_override: string | null }[];
        const ordered = db.prepare("SELECT thread_id FROM inbox_order ORDER BY sort_index ASC, thread_id ASC").all() as { thread_id: string }[];
        return { rows: rows.map((row) => ({ threadId: row.thread_id, settledAt: row.settled_at, override: row.settled_override })), orderedIds: ordered.map((row) => row.thread_id) };
      } finally {
        db.close();
      }
    } catch (error) {
      bb.log.info(`BB Sidebar's data could not be read: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  };

  const savedForImport = async () => {
    const [settled, keys] = await Promise.all([kv.get("settled"), kv.list(ORDER_PREFIX)]);
    const orders = await Promise.all(keys.map(async (key) => [key.slice(ORDER_PREFIX.length), readOrder(await kv.get(key))] as const));
    return { settled: readSettled(settled), order: Object.fromEntries(orders) };
  };

  const previewOf = (plan: ImportPlan, done: boolean): ImportPreview => ({
    available: true,
    done,
    settled: Object.keys(plan.settled).length,
    ordered: Object.values(plan.order).reduce((total, ids) => total + ids.length, 0),
    skipped: plan.skipped,
  });
  const NOTHING_TO_IMPORT: ImportPreview = { available: false, done: false, settled: 0, ordered: 0, skipped: 0 };

  type Icon = { body: Uint8Array<ArrayBuffer>; mime: string };
  const ICON_MAX_BYTES = 1_000_000;
  const ICON_KEEP_MS = 5 * 60_000;
  const icons = new Map<string, { until: number; icon: Icon | null }>();
  const iconReads = new Map<string, Promise<Icon | null>>();

  const readIcon = async (projectId: string): Promise<Icon | null> => {
    const project = await bb.sdk.projects.get({ projectId });
    const hostId = (project.sources.find((source) => source.isDefault) ?? project.sources[0])?.hostId;
    for (const path of ICON_PATHS) {
      try {
        const file = await bb.sdk.projects.fileContent(hostId ? { projectId, hostId, path } : { projectId, path });
        if (file.sizeBytes > ICON_MAX_BYTES) continue;
        const bytes = Buffer.from(file.content, file.contentEncoding === "base64" ? "base64" : "utf8");
        return { body: new Uint8Array(bytes), mime: iconMime(path) };
      } catch (error) {
        const { status, code, message } = (error ?? {}) as { status?: unknown; code?: unknown; message?: unknown };
        const missing = status === 404 || code === "ENOENT" || (typeof message === "string" && /ENOENT|not found|does not exist/i.test(message));
        if (!missing) throw error;
      }
    }
    return null;
  };

  const iconOf = (projectId: string): Promise<Icon | null> => {
    const kept = icons.get(projectId);
    if (kept && kept.until > Date.now()) return Promise.resolve(kept.icon);
    let read = iconReads.get(projectId);
    if (!read) {
      read = readIcon(projectId)
        .then((icon) => {
          // Expired entries go as new ones arrive, so the cache holds only projects asked for lately.
          for (const [id, entry] of icons) if (entry.until < Date.now()) icons.delete(id);
          icons.set(projectId, { until: Date.now() + ICON_KEEP_MS, icon });
          return icon;
        })
        .finally(() => iconReads.delete(projectId));
      iconReads.set(projectId, read);
    }
    return read;
  };

  bb.http.route("GET", "/project-icon", async (context) => {
    const projectId = context.req.query("projectId");
    if (!isId(projectId)) return context.body(null, 400);
    let icon: Icon | null;
    try {
      icon = await iconOf(projectId);
    } catch {
      return context.body(null, 503, { "cache-control": "no-store" });
    }
    if (!icon) return context.body(null, 404, { "cache-control": "private, max-age=300" });
    return context.body(icon.body, 200, {
      "content-type": icon.mime,
      "cache-control": "private, max-age=300",
      "x-content-type-options": "nosniff",
      // A project's SVG is its own content: opened directly it must not run on bb's origin.
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    });
  });

  let policyRun: Promise<void> | null = null;
  const runPolicy = () =>
    (policyRun ??= (async () => {
      const rules = await rulesNow();
      const anyRule = rules.onMerge || rules.afterDays !== null;
      if (!anyRule && readOrder(await kv.get("auto")).length === 0) return;
      const threads = await liveThreads();
      // The lookup can take a while, so it runs outside the write queue.
      const pullRequests = anyRule ? await pullRequestsFor(threads) : new Map<string, PolicyPullRequest>();
      await serial(async () => {
        const [settled, auto, kept, superPins, lastRules] = await Promise.all([kv.get("settled"), kv.get("auto"), kv.get("kept"), kv.get("super"), kv.get("rules")]);
        const state = { settled: readSettled(settled), auto: readOrder(auto), kept: readKept(kept), superPins: readOrder(superPins) };
        const signature = JSON.stringify(rules);
        const now = Date.now();
        // With no rule on, nothing was looked up: every thread a rule settled simply goes back.
        const known = anyRule ? pullRequests : new Map(threads.flatMap((thread) => (thread.environmentId ? [[thread.environmentId, { outcome: "absent" } as PolicyPullRequest]] : [])));
        const { settle, unsettle } = decidePolicy(threads, state, known, rules, now, lastRules !== signature);
        if (lastRules !== signature) await kv.set("rules", signature);
        if (settle.length === 0 && unsettle.length === 0) return;
        let nextSettled = state.settled;
        for (const id of settle) nextSettled = mergeSettled(nextSettled, id, now);
        for (const id of unsettle) nextSettled = mergeSettled(nextSettled, id, null);
        const gone = new Set(unsettle);
        const nextAuto = [...new Set([...state.auto.filter((id) => !gone.has(id)), ...settle])].filter((id) => nextSettled[id] !== undefined);
        await kv.set("settled", nextSettled);
        await kv.set("auto", nextAuto);
        publish({ kind: "policy", settled: nextSettled, auto: nextAuto });
      });
    })().finally(() => {
      policyRun = null;
    }));

  /** Folds projects whose threads have all been settled for the set time. With the option off this reads only the settings. */
  const runAutoCollapse = async () => {
    const values = (await settings.get()) as Record<string, unknown>;
    if (!settingOn(values, "autoCollapse")) return;
    const threads = (await liveThreads()).filter((thread) => thread.listed);
    await serial(async () => {
      const [settled, done, savedFolds] = await Promise.all([kv.get("settled"), kv.get("collapsed"), kv.get("folds")]);
      const known = readSettled(done);
      const result = decideAutoFolds(threads, readSettled(settled), known, settingNumber(values, "autoCollapseHours"), Date.now());
      let folds = readFolds(savedFolds);
      const changed: string[] = [];
      for (const projectId of result.fold) {
        const key = `p:${projectId}`;
        const next = mergeFold(folds, key, true);
        if (next !== folds) changed.push(key);
        folds = next as string[];
      }
      if (changed.length > 0) await kv.set("folds", folds);
      if (JSON.stringify(result.done) !== JSON.stringify(known)) await kv.set("collapsed", result.done);
      for (const key of changed) publish({ kind: "fold", key, on: true });
    });
  };
  const keepNotice = (notice: Notice) =>
    serial(async () => {
      if (!settingOn((await settings.get()) as Record<string, unknown>, "noticesBox")) return;
      const head = readNoticeHead(await kv.get(NOTICE_HEAD));
      const chunk = readNoticeChunk(await kv.get(`${NOTICE_PREFIX}${head.chunk}`));
      const next = addNotice(head, chunk, notice);
      await kv.set(`${NOTICE_PREFIX}${next.head.chunk}`, next.chunk);
      await kv.set(NOTICE_HEAD, next.head);
      // Only the newest MAX_NOTICES are kept: a chunk that falls out goes once the next one starts.
      if (next.drop !== null) await kv.delete(`${NOTICE_PREFIX}${next.drop}`);
      bb.realtime.publish(NOTICES_CHANNEL, { kind: "new", notice: next.chunk[next.chunk.length - 1]!, head: next.head } satisfies NoticeChange);
    });
  // BB broadcasts notifications to its connected clients and stores none, so the backend stays connected as one,
  // but only while the notifications box is on: BB counts a connected client as someone around.
  // It waits on the socket; the only timer is the retry after a lost connection.
  const boxListeners = new Set<() => void>();
  settings.onChange((next, prev) => {
    const now = next as Record<string, unknown>;
    if (settingOn(now, "noticesBox") !== settingOn(prev as Record<string, unknown>, "noticesBox")) boxListeners.forEach((listener) => listener());
  });
  const boxOn = async () => settingOn((await settings.get()) as Record<string, unknown>, "noticesBox");
  bb.background.service("notices", {
    start: async (signal) => {
      let wait = NOTICE_RETRY;
      while (!signal.aborted) {
        if (!(await boxOn())) {
          await new Promise<void>((done) => {
            const finish = () => {
              boxListeners.delete(finish);
              done();
            };
            boxListeners.add(finish);
            signal.addEventListener("abort", finish, { once: true });
          });
          continue;
        }
        await new Promise<void>((done) => {
          let socket: WebSocket;
          try {
            socket = new WebSocket(`${bb.server.loopbackBaseUrl.replace(/^http/, "ws")}/ws`);
          } catch {
            done();
            return;
          }
          const stop = () => socket.close();
          signal.addEventListener("abort", stop, { once: true });
          // Turning the box off closes the connection; the loop then waits for it to come back on.
          boxListeners.add(stop);
          socket.addEventListener("open", () => {
            wait = NOTICE_RETRY;
          });
          socket.addEventListener("message", (event) => {
            const notice = readNoticeSignal(String(event.data), Date.now());
            if (notice) keepNotice(notice).catch((error) => bb.log.warn(`Keeping a notification failed: ${String(error)}`));
          });
          socket.addEventListener("error", stop);
          socket.addEventListener("close", () => {
            signal.removeEventListener("abort", stop);
            boxListeners.delete(stop);
            done();
          });
        });
        if (signal.aborted) return;
        if (!(await boxOn())) continue;
        await new Promise<void>((done) => {
          const timer = setTimeout(done, wait);
          signal.addEventListener("abort", () => {
            clearTimeout(timer);
            done();
          }, { once: true });
        });
        wait = Math.min(NOTICE_RETRY_MOST, wait * 2);
      }
    },
  });

  // The rules run after threads finish turns or are settled, at most once per RULES_GAP_MS; a daily run catches what
  // only time changes (a thread going quiet, a pull request merged with nothing else happening).
  const runRules = () => {
    lastRulesAt = Date.now();
    void runPolicy().catch((error) => bb.log.warn(`Auto-settle failed: ${String(error)}`));
    void runAutoCollapse().catch((error) => bb.log.warn(`Auto-collapse failed: ${String(error)}`));
  };
  let lastRulesAt = 0;
  let rulesTimer: ReturnType<typeof setTimeout> | null = null;
  const rulesSoon = () => {
    if (rulesTimer) return;
    rulesTimer = setTimeout(() => {
      rulesTimer = null;
      runRules();
    }, Math.max(RULES_WAIT_MS, lastRulesAt + RULES_GAP_MS - Date.now()));
  };
  bb.onDispose(() => {
    if (rulesTimer) clearTimeout(rulesTimer);
  });
  for (const event of ["thread.idle", "thread.archived"] as const) bb.events.on(event, rulesSoon);
  bb.background.schedule("rules", "17 4 * * *", runRules);

  bb.rpc.register(rpcContract, {
    state: async () => {
      ports.request();
      const [pins, folds, superPins, settled, auto, projects, orderKeys, filed] = await Promise.all([
        kv.get("pins"),
        kv.get("folds"),
        kv.get("super"),
        kv.get("settled"),
        kv.get("auto"),
        kv.get("projects"),
        kv.list(ORDER_PREFIX),
        kv.get("filed"),
      ]);
      const orders = await Promise.all(orderKeys.map(async (key) => [key.slice(ORDER_PREFIX.length), readOrder(await kv.get(key))] as const));
      return {
        pins: readPins(pins),
        folds: readFolds(folds),
        superPins: readOrder(superPins),
        settled: readSettled(settled),
        auto: readOrder(auto),
        projects: readProjects(projects),
        order: Object.fromEntries(orders),
        filed: readFiled(filed),
        limits: limits.all(),
        ports: ports.all(),
      };
    },
    ports_refresh: async () => {
      await ports.refresh();
      return null;
    },
    port_stop: async ({ id, port }) => {
      await ports.stop(id, port);
      return null;
    },
    limit_continue: async ({ id, at }) => {
      await limits.schedule(id, at);
      return null;
    },
    limit_cancel: async ({ id }) => {
      await limits.cancel(id);
      return null;
    },
    fold: ({ key, on }) =>
      serial(async () => {
        const folds = readFolds(await kv.get("folds"));
        const next = mergeFold(folds, key, on);
        if (next !== folds) {
          await kv.set("folds", next);
          publish({ kind: "fold", key, on });
        }
        return null;
      }),
    super_pin: ({ id, on }) =>
      serial(async () => {
        const ids = readOrder(await kv.get("super"));
        const next = mergeSuper(ids, id, on);
        if (next !== ids) {
          await kv.set("super", next);
          publish({ kind: "super", ids: [...next] });
        }
        return null;
      }),
    settle: ({ id, on }) =>
      serial(async () => {
        await settle(id, on);
        rulesSoon();
        return null;
      }),
    move: ({ effects }) =>
      serial(async () => {
        for (const effect of effects) await perform(effect);
        return null;
      }),
    sections: ({ projectId, value }) =>
      serial(async () => {
        const projects = readProjects(await kv.get("projects"));
        if (value) projects.sections[projectId] = value;
        else delete projects.sections[projectId];
        await kv.set("projects", projects);
        publish({ kind: "sections", projectId, value });
        return null;
      }),
    folders: ({ projectId, folders }) =>
      serial(async () => {
        const projects = readProjects(await kv.get("projects"));
        const before = projects.folders?.[projectId] ?? [];
        const all = { ...projects.folders };
        if (folders.length) all[projectId] = folders;
        else delete all[projectId];
        await kv.set("projects", { ...projects, folders: all });
        publish({ kind: "folders", projectId, folders });
        // A folder that went takes its threads back to Active, and its order with it.
        const kept = new Set(folders.map((folder) => folder.id));
        const gone = before.filter((folder) => !kept.has(folder.id)).map((folder) => folder.id);
        if (gone.length) {
          const filed = readFiled(await kv.get("filed"));
          const next = Object.fromEntries(Object.entries(filed).filter(([, folder]) => !gone.includes(folder)));
          if (Object.keys(next).length !== Object.keys(filed).length) await kv.set("filed", next);
          for (const id of gone) await kv.delete(ORDER_PREFIX + id);
          await forgetFolds(gone.map((id) => `s:${projectId}:${id}`));
        }
        return null;
      }),
    file: ({ id, folder }) =>
      serial(async () => {
        await file(id, folder);
        return null;
      }),
    auto_settle: async () => {
      await runPolicy();
      return null;
    },
    import_preview: async () => {
      const source = await readSidebar();
      if (!source) return NOTHING_TO_IMPORT;
      const done = (await kv.get("imported")) !== undefined;
      return previewOf(planImport(source.rows, source.orderedIds, await liveThreads(), await savedForImport()), done);
    },
    import_apply: async () => {
      const source = await readSidebar();
      if (!source) return NOTHING_TO_IMPORT;
      const threads = await liveThreads();
      return serial(async () => {
        if ((await kv.get("imported")) !== undefined) return previewOf(planImport(source.rows, source.orderedIds, threads, await savedForImport()), true);
        const saved = await savedForImport();
        const plan = planImport(source.rows, source.orderedIds, threads, saved);
        let settled = saved.settled;
        for (const [id, at] of Object.entries(plan.settled)) settled = mergeSettled(settled, id, at);
        await kv.set("settled", settled);
        for (const [projectId, ids] of Object.entries(plan.order)) {
          await kv.set(ORDER_PREFIX + projectId, ids);
          publish({ kind: "order", projectId, ids });
        }
        await kv.set("imported", Date.now());
        publish({ kind: "policy", settled, auto: readOrder(await kv.get("auto")) });
        return previewOf(plan, true);
      });
    },
    project_color: ({ projectId, color }) =>
      serial(async () => {
        const projects = readProjects(await kv.get("projects"));
        const colors = { ...projects.colors };
        if (color) colors[projectId] = color;
        else delete colors[projectId];
        await kv.set("projects", { ...projects, colors });
        publish({ kind: "color", projectId, color });
        return null;
      }),
    project_rename: async ({ projectId, name }) => {
      const project = await bb.sdk.projects.get({ projectId });
      if (project.kind !== "standard") throw new Error("Personal projects cannot be renamed");
      await bb.sdk.projects.update({ projectId, name });
      return null;
    },
    project_remove: async ({ projectId, confirmation }) => {
      const project = await bb.sdk.projects.get({ projectId });
      if (project.kind !== "standard") throw new Error("Personal projects cannot be removed");
      if (confirmation !== project.name) throw new Error("Enter the project name exactly as shown");
      await bb.sdk.projects.delete({ projectId });
      icons.delete(projectId);
      return serial(async () => {
        const projects = readProjects(await kv.get("projects"));
        const colors = { ...projects.colors };
        const sections = { ...projects.sections };
        const folders = { ...projects.folders };
        const gone = (folders[projectId] ?? []).map((folder) => folder.id as string);
        delete colors[projectId];
        delete sections[projectId];
        delete folders[projectId];
        if (gone.length) {
          const filed = readFiled(await kv.get("filed"));
          await kv.set("filed", Object.fromEntries(Object.entries(filed).filter(([, folder]) => !gone.includes(folder))));
          for (const id of gone) await kv.delete(ORDER_PREFIX + id);
          publish({ kind: "folders", projectId, folders: [] });
        }
        const folds = readFolds(await kv.get("folds"));
        await forgetFolds(folds.filter((key) => key === `p:${projectId}` || key.startsWith(`s:${projectId}:`)));
        await kv.set("projects", { ...projects, colors, sections, folders, order: projects.order.filter((id) => id !== projectId), omitted: projects.omitted.filter((id) => id !== projectId) });
        await kv.delete(ORDER_PREFIX + projectId);
        // Every key it cleaned, so other windows drop it now rather than on reload.
        publish({ kind: "color", projectId, color: null });
        publish({ kind: "sections", projectId, value: null });
        publish({ kind: "order", projectId, ids: [] });
        publish({ kind: "projectOrder", ids: projects.order.filter((id) => id !== projectId) });
        publish({ kind: "omitted", ids: projects.omitted.filter((id) => id !== projectId) });
        return null;
      });
    },
    omit: ({ projectId, on }) =>
      serial(async () => {
        const projects = readProjects(await kv.get("projects"));
        const omitted = on ? [...new Set([...projects.omitted, projectId])] : projects.omitted.filter((id) => id !== projectId);
        await kv.set("projects", { ...projects, omitted });
        publish({ kind: "omitted", ids: omitted });
        return null;
      }),
    set_setting: async ({ key, value }) => {
      await settings.experimental_set({ [key]: value });
      return null;
    },
    set_choice: async ({ key, value }) => {
      await settings.experimental_set({ [key]: value } as never);
      return null;
    },
    set_number: async ({ key, value }) => {
      const { min, max } = SETTINGS[key];
      await settings.experimental_set({ [key]: Math.round(Math.min(max, Math.max(min, value))) });
      return null;
    },
    thread_details: async ({ id }) => {
      const latest = async (type: string) => {
        const events = await bb.sdk.threads.events.list({ threadId: id, order: "desc", limit: "1", types: [type] } as never);
        return (events as unknown as { data?: unknown }[])[0]?.data;
      };
      // bb serves at most 100 events a page, so a long thread takes a few.
      const countTurns = async () => {
        const known = turnCounts.get(id);
        let counted = 0;
        let newest = known?.seq;
        let before: string | undefined;
        let more = known?.more ?? false;
        while (counted < MAX_TURNS_COUNTED) {
          const page = (await bb.sdk.threads.events.list({ threadId: id, order: "desc", limit: String(TURNS_PAGE), types: ["turn/started"], ...(known ? { afterSeq: known.seq } : {}), ...(before ? { beforeSeq: before } : {}) } as never)) as unknown as { seq: number | string }[];
          if (page[0] && before === undefined) newest = String(page[0].seq);
          counted += page.length;
          if (page.length < TURNS_PAGE) break;
          before = String(page[page.length - 1]!.seq);
          if (counted >= MAX_TURNS_COUNTED) more = true;
        }
        const total = (known?.counted ?? 0) + counted;
        if (newest !== undefined) {
          turnCounts.delete(id);
          turnCounts.set(id, { seq: newest, counted: total, more });
          if (turnCounts.size > MAX_TURN_COUNTS) turnCounts.delete(turnCounts.keys().next().value as string);
        }
        return { counted: total, more };
      };
      const [request, usage, context, turns] = await Promise.all([
        latest("client/turn/requested"),
        latest("thread/tokenUsage/updated"),
        latest("thread/contextWindowUsage/updated"),
        countTurns(),
      ]);
      return readDetails(request, usage, context, turns.counted, turns.more);
    },
    // Apart from the git and pull request read, which can take seconds, so the messages never wait on it.
    thread_messages: async ({ id, limit }) => {
      const found: ThreadMessage[] = [];
      const asked = new Set<string>();
      let before: string | undefined;
      const pages = Math.min(MAX_REPLY_PAGES, Math.max(REPLY_PAGES, limit));
      for (let page = 0; page < pages && found.length < limit; page += 1) {
        const events = (await bb.sdk.threads.events.list({ threadId: id, order: "desc", limit: String(TURNS_PAGE), types: MESSAGE_EVENTS, ...(before ? { beforeSeq: before } : {}) } as never)) as unknown as { seq: number; type: string; createdAt?: number; data?: unknown }[];
        collectMessages(found, events, limit, asked);
        if (events.length < TURNS_PAGE) break;
        before = String(events[events.length - 1]!.seq);
      }
      // A failed read of the queue must not cost the card its messages.
      const queued = await bb.sdk.threads.queuedMessages.list({ threadId: id }).catch(() => []);
      return [...found.reverse(), ...queuedMessagesOf(queued)];
    },
    notice_seq: async ({ threadId, at }) => {
      let before: string | undefined;
      for (let page = 0; page < NOTICE_SEQ_PAGES; page += 1) {
        const events = (await bb.sdk.threads.events.list({ threadId, order: "desc", limit: String(TURNS_PAGE), types: MESSAGE_EVENTS, ...(before ? { beforeSeq: before } : {}) } as never)) as unknown as { seq: number; type: string; createdAt?: number; data?: unknown }[];
        const seq = messageSeqAt(events, at);
        if (seq !== null) return seq;
        if (events.length < TURNS_PAGE) return null;
        before = String(events[events.length - 1]!.seq);
      }
      return null;
    },
    thread_message: async ({ id, seq }) => {
      const events = (await bb.sdk.threads.events.list({ threadId: id, order: "desc", limit: "1", types: MESSAGE_EVENTS, beforeSeq: String(seq + 1) } as never)) as unknown as { seq?: unknown; type?: unknown; data?: unknown }[];
      const event = events[0];
      return event?.seq === seq ? fullTextOf(event) : null;
    },
    thread_stop: async ({ id }) => {
      await bb.sdk.threads.stop({ threadId: id });
      return null;
    },
    pins: ({ value }) =>
      serial(async () => {
        await kv.set("pins", value);
        publish({ kind: "pins", pins: value });
        return null;
      }),
    thread_send: async ({ id, text, attachments }) => {
      const input = [...(text ? [{ type: "text" as const, text, mentions: [] }] : []), ...attachments];
      await bb.sdk.threads.send({ threadId: id, input: input as never, mode: "queue-if-active", originPluginId: bb.pluginId });
      return null;
    },
    thread_work: async ({ environmentId, environmentIds }) => {
      const rows = (pluginId: string, method: string) =>
        environmentIds.length === 0
          ? Promise.resolve({} as Record<string, unknown>)
          : bb.sdk.plugins.callRpc<Record<string, unknown>>({ pluginId, method, input: { keys: environmentIds }, outputSchema: anyRows, signal: AbortSignal.timeout(WORK_TIMEOUT) }).catch(() => ({}) as Record<string, unknown>);
      const [git, pulls] = await Promise.all([rows("bb--git", "status"), rows(PR_PLUGIN, "pullRequests")]);
      return readWork(environmentIds, git, pulls, environmentId);
    },
    notices_head: async () => {
      const [stored, open] = await Promise.all([kv.get(NOTICE_HEAD), kv.get(NOTICES_OPEN)]);
      return { ...readNoticeHead(stored), open: open === true };
    },
    notices_open: ({ open }) =>
      serial(async () => {
        await kv.set(NOTICES_OPEN, open);
        return null;
      }),
    finished_list: () => finished.list(),
    worked_list: ({ ids }) => worked.list(ids),
    finished_opened: ({ id }) => finished.opened(id),
    finished_seen: async ({ id }) => {
      await finished.seen(id);
      return null;
    },
    notices_chunk: async ({ chunk }) => readNoticeChunk(await kv.get(`${NOTICE_PREFIX}${chunk}`)),
    notices_seen: () =>
      serial(async () => {
        const head = readNoticeHead(await kv.get(NOTICE_HEAD));
        if (head.unseen === 0) return null;
        const next = { ...head, unseen: 0 };
        await kv.set(NOTICE_HEAD, next);
        bb.realtime.publish(NOTICES_CHANNEL, { kind: "seen", head: next } satisfies NoticeChange);
        return null;
      }),
    set_text: async ({ key, value }) => {
      await settings.experimental_set({ [key]: value } as never);
      return null;
    },
    reset: async ({ keys }) => {
      const chosen = keys ?? Object.keys(SETTINGS);
      await settings.experimental_set(Object.fromEntries(chosen.map((key) => [key, SETTINGS[key as keyof typeof SETTINGS].default])) as never);
      return null;
    },
  });
}
