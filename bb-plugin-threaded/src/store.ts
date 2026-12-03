// The list's one store, outside React. A status change reaches one row: `ingest` compares each thread to the
// last one by identity and wakes only the listeners of the ids that changed. The layout is rebuilt only when
// a changed field is one it depends on.
import { applyChange, mergeFold } from "./saved.ts";
import { activityAt } from "./activity.ts";
import { BUSY_STATUSES, EMPTY_STATE, type Change, type SavedState, type LimitChange, type PortChange, type RowPort, type ThreadLimit } from "./shared.ts";

/** What the store needs of a bb thread. */
export type StoreThread = {
  id: string;
  projectId: string;
  parentThreadId: string | null;
  status: string;
  hasPendingInteraction: boolean;
  /** What the thread still has going in the background; absent on older hosts. */
  activity?: { workflows: number; backgroundAgents: number; backgroundCommands: number };
  providerId?: string;
  updatedAt?: number;
  lastReadAt?: number | null;
  /** bb 0.51: the thread's last status change; reading and renaming do not move it (`activity.ts`). */
  experimental_statusChangedAt?: number;
  isUnread?: boolean;
  /** Marked unread by Threaded: its turn ended since the reader last opened it (`finished.ts`). */
  finished?: boolean;
  isPinned: boolean;
  pinnedAt: number | null;
  pinSortKey: string | null;
  isArchived: boolean;
  isHidden: boolean;
  createdAt: number;
  /** When the thread last had something new for the reader; a settled thread comes back past its settle time. */
  latestAttentionAt?: number;
  queuedWork?: string;
};

/** Whether a thread is working; an unknown status counts as idle, as bb's types ask. */
export const isWorking = (thread: Pick<StoreThread, "status">) => BUSY_STATUSES.has(thread.status);

/** Its turn is over but a background command, agent or workflow it started is still going. */
export const isTasked = ({ activity }: Pick<StoreThread, "activity">) => !!activity && activity.workflows + activity.backgroundAgents + activity.backgroundCommands > 0;

/** Waits on the reader's answer, or failed and has not been read. */
export const needsYou = (thread: Pick<StoreThread, "status" | "hasPendingInteraction" | "isUnread">) => thread.hasPendingInteraction || (thread.status === "error" && thread.isUnread === true);

/**
 * The one thing a thread most needs noticed for, most pressing first. A new kind goes in `ATTENTION_KINDS` and here;
 * the compiler then asks for its icon (`KIND_ICONS` in `Spinner.tsx`) and its words (`KIND_WORDS` in `projectActivity.ts`).
 * A row's word is `statusWord` in `layout.ts`, which keeps this order.
 */
export const ATTENTION_KINDS = ["asking", "working", "failed", "tasks", "unread"] as const;
export type AttentionKind = (typeof ATTENTION_KINDS)[number];
export function attentionKind(thread: StoreThread, settled: Readonly<Record<string, number>>): AttentionKind | null {
  if (thread.hasPendingInteraction) return "asking";
  if (isWorking(thread)) return "working";
  if (thread.status === "error" && thread.isUnread) return "failed";
  if (isTasked(thread)) return "tasks";
  return thread.isUnread && !restsSettled(thread, settled) ? "unread" : null;
}

/**
 * Settled and still resting: not woken by a question, queued work or anything new since it was settled (the rule
 * BB Sidebar's `resolveShelf` uses, MIT). A woken one is back in play, so Settle settles it again.
 */
export const restsSettled = (thread: Pick<StoreThread, "id" | "hasPendingInteraction" | "queuedWork" | "latestAttentionAt">, settled: Readonly<Record<string, number>>) => {
  const at = settled[thread.id];
  return at !== undefined && !thread.hasPendingInteraction && (thread.queuedWork ?? "none") === "none" && (thread.latestAttentionAt ?? 0) <= at;
};

/** Whether a change from `a` to `b` can move a row, add one or change which section it is in. */
export const movesLayout = (a: StoreThread, b: StoreThread) =>
  a.projectId !== b.projectId ||
  a.parentThreadId !== b.parentThreadId ||
  a.isPinned !== b.isPinned ||
  a.pinnedAt !== b.pinnedAt ||
  a.pinSortKey !== b.pinSortKey ||
  a.isArchived !== b.isArchived ||
  a.isHidden !== b.isHidden ||
  a.hasPendingInteraction !== b.hasPendingInteraction ||
  a.createdAt !== b.createdAt ||
  needsYou(a) !== needsYou(b) ||
  isWorking(a) !== isWorking(b);

/** Whether a change can bring a settled thread back. Only asked of settled threads: attention moves during a turn. */
export const wakesSettled = (a: StoreThread, b: StoreThread) => a.latestAttentionAt !== b.latestAttentionAt || a.queuedWork !== b.queuedWork;

type Listener = () => void;

export function createStore<T extends StoreThread>() {
  const threads = new Map<string, T>();
  const threadListeners = new Map<string, Set<Listener>>();
  const layoutListeners = new Set<Listener>();
  const changeListeners = new Set<(ids: readonly string[]) => void>();
  const savedListeners = new Set<Listener>();
  let layoutVersion = 0;
  let activeId: string | null = null;
  let mountedLists = 0;
  let hasLoaded = false;
  let fromServer = false;
  /** Set while the Active sort reads attention times. */
  let attentionSort = false;
  let activitySort = false;
  /** Set while folded threads list their busy children: a child's status then decides whether it shows. */
  let peekOn = false;
  let superPinsOn = true;
  const activeListeners = new Set<Listener>();
  let saved: SavedState = EMPTY_STATE;
  /** Fold keys with a write of ours on its way; another window's word on them waits until it lands. */
  const pendingFolds = new Map<string, number>();

  const wake = (id: string) => threadListeners.get(id)?.forEach((listener) => listener());
  const bumpLayout = () => {
    layoutVersion += 1;
    layoutListeners.forEach((listener) => listener());
  };
  const setFolds = (folds: readonly string[]) => {
    if (folds === saved.folds) return;
    saved = { ...saved, folds: folds as string[] };
    savedListeners.forEach((listener) => listener());
  };

  let limits: Record<string, ThreadLimit> = {};
  let ports: Record<string, RowPort[]> = {};

  return {
    /** Takes bb's thread array. Returns what it did, for the checks. */
    ingest(next: readonly T[]) {
      const changed: string[] = [];
      let layout = false;
      for (const thread of next) {
        const previous = threads.get(thread.id);
        if (previous === thread) continue;
        threads.set(thread.id, thread);
        changed.push(thread.id);
        if (!previous || movesLayout(previous, thread) || (saved.settled[thread.id] !== undefined && wakesSettled(previous, thread)) || (previous.latestAttentionAt !== thread.latestAttentionAt && !isWorking(thread) && (attentionSort || needsYou(thread))) || (activitySort && !isWorking(thread) && activityAt(previous) !== activityAt(thread)) || (peekOn && attentionKind(previous, saved.settled) !== attentionKind(thread, saved.settled))) layout = true;
      }
      if (threads.size > next.length) {
        const present = new Set(next.map((thread) => thread.id));
        for (const id of threads.keys()) {
          if (present.has(id)) continue;
          threads.delete(id);
          changed.push(id);
          layout = true;
        }
      }
      changed.forEach(wake);
      if (changed.length > 0) changeListeners.forEach((listener) => listener(changed));
      if (layout) bumpLayout();
      return { changed, layout };
    },
    superOn: () => superPinsOn,
    setSuperOn(on: boolean) {
      superPinsOn = on;
    },
    /** Recent: the order follows each thread's last activity, so a finished turn moves it. */
    setActivitySort(on: boolean) {
      activitySort = on;
    },
    setAttentionSort(on: boolean) {
      attentionSort = on;
    },
    setPeek(on: boolean) {
      peekOn = on;
    },
    getThread: (id: string) => threads.get(id),
    threads: () => threads.values(),
    get size() {
      return threads.size;
    },
    subscribeThread(id: string, listener: Listener) {
      let set = threadListeners.get(id);
      if (!set) threadListeners.set(id, (set = new Set()));
      set.add(listener);
      return () => {
        set.delete(listener);
        if (set.size === 0 && threadListeners.get(id) === set) threadListeners.delete(id);
      };
    },
    /** Every ingest that changed a thread, with their ids. */
    subscribeChanges(listener: (ids: readonly string[]) => void) {
      changeListeners.add(listener);
      return () => void changeListeners.delete(listener);
    },
    subscribeLayout(listener: Listener) {
      layoutListeners.add(listener);
      return () => void layoutListeners.delete(listener);
    },
    getLayoutVersion: () => layoutVersion,

    /** The open thread: wakes the row it left and the row it reached, no others. */
    setActive(id: string | null) {
      if (id === activeId) return;
      activeId = id;
      activeListeners.forEach((listener) => listener());
    },
    isActive: (id: string) => activeId === id,
    getActive: () => activeId,
    /** For the row painter, and the window, whose snapshot changes only when the open thread leaves or enters the mounted range. */
    subscribeActive(listener: Listener) {
      activeListeners.add(listener);
      return () => void activeListeners.delete(listener);
    },

    subscribeSaved(listener: Listener) {
      savedListeners.add(listener);
      return () => void savedListeners.delete(listener);
    },
    getSaved: () => saved,
    /** The saved state as loaded; a fold of ours still on its way keeps its value. */
    load({ limits: loaded, ports: loadedPorts, ...state }: SavedState & { limits?: Record<string, ThreadLimit>; ports?: Record<string, RowPort[]> }) {
      if (loadedPorts) {
        const before = ports;
        ports = loadedPorts;
        for (const id of new Set([...Object.keys(before), ...Object.keys(loadedPorts)])) if (JSON.stringify(before[id]) !== JSON.stringify(loadedPorts[id])) wake(id);
      }
      if (loaded) {
        const before = limits;
        limits = loaded;
        for (const id of new Set([...Object.keys(before), ...Object.keys(loaded)])) if (before[id] !== loaded[id]) wake(id);
      }
      let folds: readonly string[] = state.folds;
      for (const key of pendingFolds.keys()) folds = mergeFold(folds, key, saved.folds.includes(key));
      saved = { ...state, folds: folds as string[] };
      hasLoaded = true;
      fromServer = true;
      savedListeners.forEach((listener) => listener());
      bumpLayout();
    },
    /** The saved state really arrived, not just given up on: only then may an order be written over it. */
    hasSaved: () => fromServer,
    /** The saved state has arrived, or will not: the list can draw once instead of redrawing when it lands. */
    isLoaded: () => hasLoaded,
    markLoaded() {
      if (hasLoaded) return;
      hasLoaded = true;
      savedListeners.forEach((listener) => listener());
    },
    /** A fold from this window: shown now, then `write` saves it. A failed write puts it back. */
    async fold(key: string, on: boolean, write: (key: string, on: boolean) => Promise<unknown>) {
      const before = saved.folds.includes(key);
      setFolds(mergeFold(saved.folds, key, on));
      pendingFolds.set(key, (pendingFolds.get(key) ?? 0) + 1);
      let failed = false;
      try {
        await write(key, on);
      } catch {
        failed = true;
      }
      const left = (pendingFolds.get(key) ?? 1) - 1;
      if (left > 0) pendingFolds.set(key, left);
      else pendingFolds.delete(key);
      // Only the newest write may undo itself: a later one has already said what the key should be.
      if (failed && left === 0) setFolds(mergeFold(saved.folds, key, before));
      return !failed;
    },
    /** What another window saved, or the backend's word on a write of ours. */
    apply(change: Change) {
      if (change.kind === "fold") {
        if (!pendingFolds.has(change.key)) setFolds(mergeFold(saved.folds, change.key, change.on));
        return;
      }
      const next = applyChange(saved, change);
      if (next === saved) return;
      saved = next;
      savedListeners.forEach((listener) => listener());
    },
    getPorts: (id: string): RowPort[] | undefined => ports[id],
    applyPorts({ id, ports: list }: PortChange) {
      const next = { ...ports };
      if (list.length > 0) next[id] = list;
      else delete next[id];
      ports = next;
      wake(id);
    },
    getLimit: (id: string): ThreadLimit | undefined => limits[id],
    /** A limit changed: wakes that one row. */
    applyLimit({ id, limit }: LimitChange) {
      const next = { ...limits };
      if (limit) next[id] = limit;
      else delete next[id];
      limits = next;
      wake(id);
    },
    /** Whether a list is on the page: the menu's actions are offered only then. */
    listMounted: () => mountedLists > 0,
    mountList() {
      mountedLists += 1;
      return () => {
        mountedLists -= 1;
      };
    },
  };
}

export type Store<T extends StoreThread = StoreThread> = ReturnType<typeof createStore<T>>;
