// What a folded project, section or thread is hiding: threads waiting on the reader, working, failed, with background tasks, or unread. One pass over the
// threads when one of those facts changes; each title subscribes to its own line, so only the title that changed renders.
import { NEEDS_FOLD_KEY, placedIn, projectFoldKey, sectionFoldKey, sectionOf, standsAlone, SUPER_FOLD_KEY, threadFoldKey } from "./layout.ts";
import { ALL_PROJECTS, DEFAULT_SECTIONS, type SavedState } from "./shared.ts";
import { ATTENTION_KINDS, attentionKind, isTasked, type AttentionKind, type StoreThread } from "./store.ts";

export type ProjectActivity = Record<AttentionKind, number>;

type ActivitySaved = Pick<SavedState, "settled" | "superPins"> & { projects: Pick<SavedState["projects"], "sections"> };

export const NOTHING = ATTENTION_KINDS.map(() => 0).join(":");

/**
 * Each thread counts once, under the thing that most needs the reader; an unread thread resting in Settled stays quiet.
 * Lines are keyed by fold key. A thread counts for every parent it sits under, for its project, and for the section its
 * family is in; a Super Pin's family counts for Super Pins and its project, because its rows are up in Super Pins.
 */
export function activityByProject(threads: Iterable<StoreThread>, saved: ActivitySaved) {
  const shown = new Map<string, StoreThread>();
  for (const thread of threads) if (!thread.isArchived && !thread.isHidden) shown.set(thread.id, thread);
  const superPins = new Set(saved.superPins);
  const found = new Map<string, ProjectActivity>();
  const count = (key: string, kind: keyof ProjectActivity) => {
    const row = found.get(key) ?? { asking: 0, working: 0, failed: 0, tasks: 0, unread: 0 };
    row[kind] += 1;
    found.set(key, row);
  };
  for (const thread of shown.values()) {
    const kind = attentionKind(thread, saved.settled);
    if (!kind) continue;
    const seen = new Set([thread.id]);
    let home = thread;
    let pinned = superPins.has(thread.id);
    for (;;) {
      const parent = home.parentThreadId === null ? undefined : shown.get(home.parentThreadId);
      if (!parent || seen.has(parent.id) || standsAlone(home, parent, saved.settled)) break;
      seen.add(parent.id);
      count(threadFoldKey(parent.id), kind);
      pinned ||= superPins.has(parent.id);
      home = parent;
    }
    if (pinned) {
      count(SUPER_FOLD_KEY, kind);
      count(projectFoldKey(thread.projectId), kind);
      continue;
    }
    const config = saved.projects.sections[thread.projectId] ?? saved.projects.sections[ALL_PROJECTS] ?? DEFAULT_SECTIONS;
    const section = placedIn(sectionOf(home, saved.settled), config.off);
    if (!section) continue;
    count(projectFoldKey(thread.projectId), kind);
    count(sectionFoldKey(thread.projectId, section), kind);
  }
  return found;
}

export const packActivity = (activity: ProjectActivity) => ATTENTION_KINDS.map((kind) => activity[kind]).join(":");

export function readActivity(packed: string): ProjectActivity {
  const counts = packed.split(":").map(Number);
  return Object.fromEntries(ATTENTION_KINDS.map((kind, index) => [kind, counts[index] ?? 0])) as ProjectActivity;
}

/** The same line for one list of threads, for a fold that is not one of the sidebar's. */
export function packedActivity(threads: Iterable<StoreThread>, settled: Readonly<Record<string, number>>) {
  const found: ProjectActivity = { asking: 0, working: 0, failed: 0, tasks: 0, unread: 0 };
  for (const thread of threads) {
    const kind = attentionKind(thread, settled);
    if (kind) found[kind] += 1;
  }
  return packActivity(found);
}

/** Which kinds are there, most pressing first. How many does not matter: it is a notice to look inside. */
export function activityKinds(activity: ProjectActivity) {
  return ATTENTION_KINDS.filter((kind) => activity[kind] > 0);
}

/** Projects and parent threads always show their state, as one icon; sections and the two top groups list what a fold hides. */
export const showsTopStatus = (foldKey: string) => (foldKey.startsWith("p:") || foldKey.startsWith("t:")) && foldKey !== SUPER_FOLD_KEY && foldKey !== NEEDS_FOLD_KEY;

export const pillKinds = (activity: ProjectActivity, top: boolean) => (top ? activityKinds(activity).slice(0, 1) : activityKinds(activity));

const KIND_WORDS: Record<AttentionKind, string> = { asking: "waiting for you", working: "working", failed: "failed", tasks: "background tasks", unread: "unread" };

export const activityLabel = (activity: ProjectActivity) => activityKinds(activity).map((kind) => KIND_WORDS[kind]).join(", ");

/** Holds each fold's line and wakes only the listeners whose line changed. */
export function createActivityPaint() {
  let lines = new Map<string, string>();
  const listeners = new Map<string, Set<() => void>>();
  return {
    get: (key: string) => lines.get(key) ?? NOTHING,
    subscribe(key: string, listener: () => void) {
      const set = listeners.get(key) ?? new Set();
      listeners.set(key, set);
      set.add(listener);
      return () => {
        set.delete(listener);
        if (set.size === 0) listeners.delete(key);
      };
    },
    update(found: ReadonlyMap<string, ProjectActivity>) {
      const next = new Map([...found].map(([id, row]) => [id, packActivity(row)]));
      const before = lines;
      lines = next;
      for (const [id, set] of listeners) {
        if ((before.get(id) ?? NOTHING) !== (next.get(id) ?? NOTHING)) set.forEach((listener) => listener());
      }
    },
  };
}

export const activityPaint = createActivityPaint();

const signature = (thread: StoreThread | undefined) =>
  thread ? `${thread.projectId}|${thread.parentThreadId}|${thread.isPinned}|${thread.isHidden}|${thread.status}|${thread.isArchived}|${thread.isUnread}|${thread.hasPendingInteraction}|${isTasked(thread)}|${thread.queuedWork}|${thread.latestAttentionAt}` : "";

type ActivityStore = {
  threads(): Iterable<StoreThread>;
  getThread(id: string): StoreThread | undefined;
  getSaved(): ActivitySaved;
  subscribeChanges(listener: (ids: readonly string[]) => void): () => void;
  subscribeSaved(listener: () => void): () => void;
};

export function attachProjectActivity(store: ActivityStore, paint = activityPaint, superOn = true) {
  const seen = new Map<string, string>();
  const repaint = () => {
    const saved = store.getSaved();
    paint.update(activityByProject(store.threads(), superOn ? saved : { ...saved, superPins: [] }));
  };
  for (const thread of store.threads()) seen.set(thread.id, signature(thread));
  repaint();
  const stopChanges = store.subscribeChanges((ids) => {
    let moved = false;
    for (const id of ids) {
      const now = signature(store.getThread(id));
      if ((seen.get(id) ?? "") === now) continue;
      moved = true;
      if (now) seen.set(id, now);
      else seen.delete(id);
    }
    if (moved) repaint();
  });
  const stopSaved = store.subscribeSaved(repaint);
  return () => {
    stopChanges();
    stopSaved();
  };
}
