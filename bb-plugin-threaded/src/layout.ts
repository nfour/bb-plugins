// What the list shows, as one flat array of items. Pure.
import { activityAt } from "./activity.ts";
import { ALL_PROJECTS, DEFAULT_SECTIONS, isFolderId, withFolders, type ActiveSort, type Folder, type FolderId, type SavedState, type Section, type SectionConfig } from "./shared.ts";
import { attentionKind, isTasked, isWorking, needsYou, restsSettled, type AttentionKind, type StoreThread } from "./store.ts";

export type { Section };
export const SECTION_TITLES: Record<"pinned" | "active" | "settled", string> = { pinned: "Pinned", active: "Active", settled: "Settled" };

export const SUPER_FOLD_KEY = "p:super";
export const NEEDS_FOLD_KEY = "p:needs";
export const projectFoldKey = (projectId: string) => `p:${projectId}`;
export const sectionFoldKey = (projectId: string, section: Section) => `s:${projectId}:${section}`;
export const threadFoldKey = (id: string) => `t:${id}`;


export type Item =
  /** The line between Needs You or Super Pins and the first project: a section row with only its rule. */
  | { kind: "divider"; key: string }
  | { kind: "needs"; key: string; foldKey: string; count: number; folded: boolean; foldedByDefault: boolean }
  /** A link to the thread; its full row stays in its project. */
  | { kind: "needsRow"; key: string; id: string; edge?: string; edgeLive?: boolean }
  | { kind: "super"; key: string; foldKey: string; count: number; folded: boolean; foldedByDefault: boolean }
  | { kind: "project"; key: string; foldKey: string; projectId: string; title: string; color: string | null; edge?: string; edgeLive?: boolean; count: number; folded: boolean; foldedByDefault: boolean }
  | { kind: "section"; key: string; foldKey: string; section: Section; folder?: Folder; edge?: string; edgeLive?: boolean; count: number; folded: boolean; foldedByDefault: boolean }
  | { kind: "row"; key: string; id: string; depth: number; foldKey: string | null; folded: boolean; bare?: Section; alone?: string; edge?: string; edgeLive?: boolean; settled?: boolean; kids?: number; rails?: string; more?: boolean; opens?: boolean }
  | { kind: "stub"; key: string; id: string; depth: number; bare?: Section; edge?: string; edgeLive?: boolean; rails?: string; more?: boolean; opens?: boolean };

const hueOf = (text: string) => {
  let hash = 0;
  for (let index = 0; index < text.length; index += 1) hash = (hash * 31 + text.charCodeAt(index)) >>> 0;
  return hash % 360;
};

/** A steady colour for a project or provider that has none chosen. */
export const autoColor = (text: string) => `oklch(0.72 0.11 ${hueOf(text)})`;

const seedOf = (text: string) => {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193) >>> 0;
  return hash;
};

/** An RGB colour at one strength, so every seeded project reads equally well in both themes. */
function seededRgb(hue: number) {
  const saturation = 0.55;
  const lightness = 0.62;
  const reach = saturation * Math.min(lightness, 1 - lightness);
  const channel = (shift: number) => {
    const at = (shift + hue / 30) % 12;
    const value = lightness - reach * Math.max(-1, Math.min(at - 3, 9 - at, 1));
    return Math.round(value * 255).toString(16).padStart(2, "0");
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

/**
 * From Project Title: each project's default colour, seeded from its title. Two projects never get the same one:
 * the later (by title, then id) steps round the wheel, and a colour the reader chose for a project is not reused.
 */
export function titleColors(projects: readonly { id: string; name: string }[], chosen: Readonly<Record<string, string>> = {}): Map<string, string> {
  const taken = new Set(Object.values(chosen).map((color) => color.toLowerCase()));
  const colors = new Map<string, string>();
  const ordered = [...projects].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : 1));
  for (const project of ordered) {
    const seed = seedOf(project.name);
    let color = seededRgb(seed % 360);
    for (let step = 1; taken.has(color) && step < 720; step += 1) color = seededRgb(((seed % 360) + step * 137.5) % 360);
    taken.add(color);
    colors.set(project.id, color);
  }
  return colors;
}

/** The word at a row's right edge. Worked out when the row renders: there is no clock. */
export function statusWord(thread: Pick<StoreThread, "status" | "hasPendingInteraction" | "isUnread" | "updatedAt" | "activity" | "finished" | "id" | "createdAt" | "lastReadAt" | "latestAttentionAt" | "experimental_statusChangedAt">, now: number): { word: string; tone: "ask" | "work" | "task" | "fail" | "new" | "quiet" } {
  if (thread.hasPendingInteraction) return { word: "Needs you", tone: "ask" };
  if (isWorking(thread)) return { word: "Working", tone: "work" };
  if (thread.status === "error") return { word: "Failed", tone: "fail" };
  if (isTasked(thread)) return { word: "Tasks", tone: "task" };
  // A finished turn shows only the unread icon: the word read as if the work itself were done.
  if (thread.isUnread) return { word: thread.finished ? "" : "Unread", tone: "new" };
  return { word: ageLabel(activityAt(thread), now), tone: "quiet" };
}

/**
 * Which guide lines pass through each nested row, read from the list alone so a row
 * scrolled out of the window cannot break a line. `rails` are the ancestor levels whose
 * line runs on past this row, `more` says this row's own level continues below it.
 */
export function markGuides(items: Item[]) {
  const below = new Set<number>();
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index]!;
    if (item.kind !== "row" && item.kind !== "stub") {
      below.clear();
      continue;
    }
    const next = items[index + 1];
    item.opens = !!next && (next.kind === "row" || next.kind === "stub") && next.depth > item.depth;
    for (const level of [...below]) if (level > item.depth) below.delete(level);
    if (item.depth >= 2) {
      const rails: number[] = [];
      for (let level = 2; level < item.depth; level += 1) if (below.has(level)) rails.push(level);
      item.rails = rails.join(",");
      item.more = below.has(item.depth);
    }
    below.add(item.depth);
  }
}

/**
 * One section per thread. Pinned wins over Working; a settled thread that woke is back in Active.
 */
export function sectionOf(thread: StoreThread, settled: Readonly<Record<string, number>>, filed?: Readonly<Record<string, FolderId>>): Section {
  if (thread.isPinned) return "pinned";
  // Only a top-level thread is in a folder: a child follows its parent. A folder holds its threads while they work.
  const folder = thread.parentThreadId ? undefined : filed?.[thread.id];
  if (isWorking(thread)) return folder ?? "active";
  return restsSettled(thread, settled) ? "settled" : (folder ?? "active");
}

/**
 * Only Settled can leave the list: Pinned and Active switched off keep their threads, without a header. A folder that
 * is off, or no longer in the project, gives its threads back to Active.
 */
export function placedIn(section: Section, off: readonly Section[], order?: readonly Section[]): Section | null {
  if (isFolderId(section) && (off.includes(section) || (order && !order.includes(section)))) return placedIn("active", off);
  return section === "settled" && off.includes(section) ? null : section;
}

/** A saved key means "differs from the default", so a group's default can change without rewriting anything. */
export const isFolded = (folds: ReadonlySet<string>, key: string, foldedByDefault: boolean) => folds.has(key) !== foldedByDefault;

const byPin = (a: StoreThread, b: StoreThread) => {
  if (a.pinSortKey !== null && b.pinSortKey !== null && a.pinSortKey !== b.pinSortKey) return a.pinSortKey < b.pinSortKey ? -1 : 1;
  if ((a.pinSortKey === null) !== (b.pinSortKey === null)) return a.pinSortKey === null ? 1 : -1;
  return (a.pinnedAt ?? 0) - (b.pinnedAt ?? 0) || a.id.localeCompare(b.id);
};
const byNewest = (a: StoreThread, b: StoreThread) => b.createdAt - a.createdAt || a.id.localeCompare(b.id);

/** A short age for a row's second line. Worked out when the row renders: there is no clock. */
export function ageLabel(at: number, now: number) {
  const minutes = Math.floor((now - at) / 60000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return days < 30 ? `${days}d` : `${Math.floor(days / 30)}mo`;
}

const attention = (thread: StoreThread) => thread.latestAttentionAt ?? thread.createdAt;

/** Active's order. Manual: threads never placed by hand come first, newest on top, then the saved order. */
function activeOrder(sort: ActiveSort, saved: readonly string[] | undefined) {
  if (sort === "recent") return (a: StoreThread, b: StoreThread) => activityAt(b) - activityAt(a) || byNewest(a, b);
  if (sort === "waiting") return (a: StoreThread, b: StoreThread) => attention(a) - attention(b) || byNewest(a, b);
  if (sort === "created" || !saved?.length) return byNewest;
  const rank = new Map(saved.map((id, index) => [id, index]));
  return (a: StoreThread, b: StoreThread) => (rank.get(a.id) ?? -1) - (rank.get(b.id) ?? -1) || byNewest(a, b);
}

/** A project's own sections, else the ones every project follows. */
export const sectionConfigOf = (sections: Readonly<Record<string, SectionConfig>>, projectId: string, folders?: Readonly<Record<string, readonly Folder[]>>) =>
  withFolders(sections[projectId] ?? sections[ALL_PROJECTS] ?? DEFAULT_SECTIONS, folders?.[projectId]);

/** Pinned or Active switched off: its threads stay, without a header. */
const isBareIn = (config: SectionConfig, section: Section) => section !== "settled" && config.off.includes(section);

/** Lists without a header come first, so their rows never read as part of a section above. */
const sectionRun = (config: SectionConfig) => [...config.order.filter((section) => isBareIn(config, section)), ...config.order.filter((section) => !isBareIn(config, section))];

const sectionSort = (section: Section, sort: ActiveSort, order: readonly string[] | undefined) =>
  section === "pinned" ? byPin : section === "active" || isFolderId(section) ? activeOrder(sort, order) : byNewest;
/** A folder keeps its own manual order, saved under its id; every other section under the project's (or parent's). */
const orderKeyOf = (section: Section, orderKey: string) => (isFolderId(section) ? section : orderKey);

/**
 * A child normally sits under its parent. It gets its own place when it is settled and the parent is not, so settling
 * a child moves it to Settled; and when it needs the reader under a settled parent, so it is not lost in a folded group.
 */
export function standsAlone(child: StoreThread, parent: StoreThread, settled: Readonly<Record<string, number>>) {
  const own = sectionOf(child, settled);
  const above = sectionOf(parent, settled);
  if (own === "settled") return above !== "settled";
  return above === "settled" && ((own === "active" && isWorking(child)) || child.hasPendingInteraction);
}

/**
 * Whether the open thread is kept in the list past a fold: under a folded parent, or under a folded project when it is
 * one of the project's own threads. A child inside a folded project leaves the project fully folded.
 */
export function keepsOpen(thread: StoreThread, threadOf: (id: string) => StoreThread | undefined, folds: ReadonlySet<string>): boolean {
  if (isFolded(folds, projectFoldKey(thread.projectId), false)) return !thread.parentThreadId;
  const seen = new Set([thread.id]);
  for (let at = thread.parentThreadId; at && !seen.has(at); ) {
    seen.add(at);
    if (isFolded(folds, threadFoldKey(at), true)) return true;
    at = threadOf(at)?.parentThreadId ?? null;
  }
  return false;
}

/** A part of the sidebar drawn in a hover card: a project's sections and rows, or one thread's descendants. */
export type ListScope = { project: string } | { thread: string };

export function buildLayout(
  all: Iterable<StoreThread>,
  projects: readonly { id: string; name: string }[],
  saved: Pick<SavedState, "folds" | "superPins" | "settled"> & { projects: Omit<SavedState["projects"], "colors"> & Partial<Pick<SavedState["projects"], "colors">> } & Partial<Pick<SavedState, "order" | "filed">>,
  { stubs = true, sort = "manual", needs = false, only = null, divider = false, countNested = false, superOn = true, scope = null, peek = null, peekProjects = null, keep = null, pinnedKids = false }: { pinnedKids?: boolean; peek?: ReadonlySet<AttentionKind> | null; peekProjects?: ReadonlySet<AttentionKind> | null; keep?: string | null; scope?: ListScope | null; superOn?: boolean; stubs?: boolean; sort?: ActiveSort; needs?: boolean; only?: ReadonlySet<string> | null; divider?: boolean; countNested?: boolean } = {},
): Item[] {
  const shown = new Map<string, StoreThread>();
  for (const thread of all) if (!thread.isArchived && !thread.isHidden && (!only || only.has(thread.id))) shown.set(thread.id, thread);

  const children = new Map<string, StoreThread[]>();
  const roots = new Map<string, StoreThread[]>();
  const add = (map: Map<string, StoreThread[]>, key: string, thread: StoreThread) => {
    const list = map.get(key);
    if (list) list.push(thread);
    else map.set(key, [thread]);
  };
  for (const thread of shown.values()) {
    const parent = thread.parentThreadId !== null && thread.parentThreadId !== thread.id ? shown.get(thread.parentThreadId) : undefined;
    if (parent && !standsAlone(thread, parent, saved.settled)) add(children, parent.id, thread);
    else add(roots, thread.projectId, thread);
  }
  // Pinned children come first. Within each part, the order the project's Active section uses; Manual reads each
  // parent's own saved order, so pinned children can be dragged among themselves.
  for (const [parentId, list] of children) {
    const order = activeOrder(sort, saved.order?.[parentId]);
    list.sort((a, b) => Number(b.isPinned) - Number(a.isPinned) || order(a, b));
  }

  const folds = new Set(saved.folds);
  // A search shows what it found wherever it is folded away.
  const foldedAt = (key: string, foldedByDefault: boolean) => !only && isFolded(folds, key, foldedByDefault);
  const superPins = superOn ? saved.superPins.filter((id) => shown.has(id)) : [];
  const superSet = new Set(superPins);
  const items: Item[] = [];

  const seeded = titleColors(projects, saved.projects.colors);
  const edgeFor = (projectId: string) => saved.projects.colors?.[projectId] ?? seeded.get(projectId) ?? autoColor(projectId);
  // The project's outer line lights while anything in the project works, folded or not.
  const workingProjects = new Set<string>();
  for (const thread of shown.values()) if (isWorking(thread)) workingProjects.add(thread.projectId);
  const edgeOf = (projectId: string) => ({ edge: edgeFor(projectId), edgeLive: workingProjects.has(projectId) });

  /** How many threads sit under a parent. */
  const summary = (id: string) => {
    const seen = new Set([id]);
    const walk = (at: string) => {
      for (const child of children.get(at) ?? []) {
        if (seen.has(child.id)) continue;
        seen.add(child.id);
        walk(child.id);
      }
    };
    walk(id);
    return { kids: seen.size - 1 };
  };

  /** Whether a thread, or anything under it, is pinned or has a status that keeps it showing under a folded parent. */
  const busy = new Map<string, boolean>();
  const keepsShowing = (thread: StoreThread, path: Set<string>): boolean => {
    const known = busy.get(thread.id);
    if (known !== undefined) return known;
    busy.set(thread.id, false);
    const kind = attentionKind(thread, saved.settled);
    const own = thread.id === keep || (pinnedKids && thread.isPinned) || (kind !== null && peek !== null && peek.has(kind));
    const result = own || (children.get(thread.id) ?? []).some((child) => !path.has(child.id) && keepsShowing(child, path));
    busy.set(thread.id, result);
    return result;
  };

  /** Whether a thread's own status (or being open) keeps it listed, whatever its children do. */
  const showsItself = (thread: StoreThread, kinds: ReadonlySet<AttentionKind>): boolean => {
    const kind = attentionKind(thread, saved.settled);
    return thread.id === keep || (kind !== null && kinds.has(kind));
  };

  /** A thread's full row and the family under it; a super-pinned one met below its top is a stub. */
  const family = (thread: StoreThread, depth: number, path: Set<string>, alone = false) => {
    const kids = (children.get(thread.id) ?? []).filter((child) => !path.has(child.id));
    const foldKey = kids.length > 0 ? threadFoldKey(thread.id) : null;
    // Alone (under a folded project) its children are not drawn, so its chevron shows folded too.
    const folded = foldKey !== null && (alone || foldedAt(foldKey, true));
    items.push({ kind: "row", key: `r:${thread.id}`, id: thread.id, depth, foldKey, folded, ...edgeOf(thread.projectId), settled: restsSettled(thread, saved.settled), ...(foldKey ? (countNested ? summary(thread.id) : { kids: kids.length }) : null) });
    if (alone) {
      // Its chevron opens the folded project around it as well.
      if (foldKey) (items[items.length - 1] as Item & { kind: "row" }).alone = projectFoldKey(thread.projectId);
      return;
    }
    const below = new Set(path).add(thread.id);
    // Folded, it still lists the children that are busy or pinned (the chevron stays folded: unfolding shows the rest).
    if (folded && !pinnedKids && (!peek || (peek.size === 0 && !keep))) return;
    for (const child of folded ? kids.filter((kid) => keepsShowing(kid, below)) : kids) {
      if (!superSet.has(child.id)) family(child, depth + 1, below);
      else if (stubs) items.push({ kind: "stub", key: `stub:${child.id}`, id: child.id, depth: depth + 1, ...edgeOf(child.projectId) });
    }
  };

  const intoSections = (list: readonly StoreThread[], config: SectionConfig) => {
    const bySection = new Map<Section, StoreThread[]>();
    let listed = 0;
    // The project's pill: its own top-level threads outside Settled. Children listed apart from their parent and settled threads are left out.
    let top = 0;
    for (const thread of list) {
      if (!stubs && superSet.has(thread.id)) continue;
      const section = placedIn(sectionOf(thread, saved.settled, saved.filed), config.off, config.order);
      if (!section) continue;
      listed += 1;
      if (!thread.parentThreadId && section !== "settled") top += 1;
      const rows = bySection.get(section);
      if (rows) rows.push(thread);
      else bySection.set(section, [thread]);
    }
    return { bySection, listed, top };
  };

  /** Sections in the project's order, each with its rows; `keyOf` names a section's fold, `orderKey` its saved order. */
  const addSections = (projectId: string, bySection: Map<Section, StoreThread[]>, config: SectionConfig, keyOf: (section: Section) => string, orderKey: string) => {
    const addRows = (rows: readonly StoreThread[]) => {
      for (const thread of rows) {
        if (superSet.has(thread.id)) items.push({ kind: "stub", key: `stub:${thread.id}`, id: thread.id, depth: 1, ...edgeOf(projectId) });
        else family(thread, 1, new Set());
      }
    };
    for (const section of sectionRun(config)) {
      // An empty folder still shows its header in its project's own list, so a thread can be dropped into it; not in a search.
      const emptyFolder = isFolderId(section) && orderKey === projectId && !only && !isBareIn(config, section);
      const rows = bySection.get(section) ?? (emptyFolder ? [] : undefined);
      if (!rows) continue;
      rows.sort(sectionSort(section, sort, saved.order?.[orderKeyOf(section, orderKey)]));
      if (isBareIn(config, section)) {
        const start = items.length;
        addRows(rows);
        for (let at = start; at < items.length; at += 1) {
          const item = items[at]!;
          if (item.kind === "row" || item.kind === "stub") item.bare = section;
        }
        continue;
      }
      const key = keyOf(section);
      const foldedByDefault = config.folded.includes(section);
      const sectionFolded = foldedAt(key, foldedByDefault);
      const folder = isFolderId(section) ? saved.projects.folders?.[projectId]?.find((item) => item.id === section) : undefined;
      items.push({ kind: "section", key, foldKey: key, section, ...(folder ? { folder } : null), ...edgeOf(projectId), count: rows.length, folded: sectionFolded, foldedByDefault });
      if (!sectionFolded) addRows(rows);
    }
  };

  if (scope) {
    if ("project" in scope) {
      const { bySection } = intoSections(roots.get(scope.project) ?? [], sectionConfigOf(saved.projects.sections, scope.project, saved.projects.folders));
      addSections(scope.project, bySection, sectionConfigOf(saved.projects.sections, scope.project, saved.projects.folders), (section) => sectionFoldKey(scope.project, section), scope.project);
    } else {
      const parent = shown.get(scope.thread);
      if (parent) {
        const path = new Set([parent.id]);
        for (const child of children.get(parent.id) ?? []) {
          if (!superSet.has(child.id)) family(child, 1, path);
          else if (stubs) items.push({ kind: "stub", key: `stub:${child.id}`, id: child.id, depth: 1, ...edgeOf(child.projectId) });
        }
        // Children listed in a section of their own (a settled child of a parent still at work) follow, under that section.
        const apart = (roots.get(parent.projectId) ?? []).filter((thread) => thread.parentThreadId === parent.id);
        const config = sectionConfigOf(saved.projects.sections, parent.projectId, saved.projects.folders);
        const { bySection } = intoSections(apart, { ...config, off: config.off.filter((section) => section === "settled") });
        addSections(parent.projectId, bySection, { ...config, off: [] }, (section) => sectionFoldKey(parent.id, section), parent.id);
      }
    }
    markGuides(items);
    return items;
  }

  if (needs) {
    const off = new Set(saved.projects.omitted);
    const waiting = [...shown.values()].filter((thread) => needsYou(thread) && !off.has(thread.projectId)).sort((a, b) => (b.latestAttentionAt ?? 0) - (a.latestAttentionAt ?? 0) || byNewest(a, b));
    if (waiting.length > 0) {
      const folded = foldedAt(NEEDS_FOLD_KEY, false);
      items.push({ kind: "needs", key: "needs", foldKey: NEEDS_FOLD_KEY, count: waiting.length, folded, foldedByDefault: false });
      if (!folded) for (const thread of waiting) items.push({ kind: "needsRow", key: `needs:${thread.id}`, id: thread.id, ...edgeOf(thread.projectId) });
    }
  }

  if (superPins.length > 0) {
    const folded = foldedAt(SUPER_FOLD_KEY, false);
    items.push({ kind: "super", key: "super", foldKey: SUPER_FOLD_KEY, count: superPins.length, folded, foldedByDefault: false });
    if (!folded) for (const id of superPins) family(shown.get(id)!, 1, new Set());
  }

  const omitted = new Set(saved.projects.omitted);
  const rank = new Map(saved.projects.order.map((id, index) => [id, index]));
  const ordered = projects
    .map((project, index) => ({ project, index }))
    .sort((a, b) => (rank.get(a.project.id) ?? Infinity) - (rank.get(b.project.id) ?? Infinity) || a.index - b.index);

  for (const { project } of ordered) {
    const list = roots.get(project.id);
    if (!list || omitted.has(project.id)) continue;
    const config = sectionConfigOf(saved.projects.sections, project.id, saved.projects.folders);
    const { bySection, listed, top } = intoSections(list, config);
    if (listed === 0) continue;
    const foldKey = projectFoldKey(project.id);
    const folded = foldedAt(foldKey, false);
    items.push({ kind: "project", key: foldKey, foldKey, projectId: project.id, title: project.name, color: saved.projects.colors?.[project.id] ?? null, ...edgeOf(project.id), count: top, folded, foldedByDefault: false });
    if (!folded) addSections(project.id, bySection, config, (section) => sectionFoldKey(project.id, section), project.id);
    else if (peekProjects && peek && (peekProjects.size > 0 || keep)) {
      // Folded, it still lists its own top-level threads that are busy or open, without section headers or children;
      // the project's chevron stays folded.
      for (const section of sectionRun(config)) {
        const rows = (bySection.get(section) ?? []).filter((thread) => !superSet.has(thread.id) && showsItself(thread, peekProjects));
        rows.sort(sectionSort(section, sort, saved.order?.[orderKeyOf(section, project.id)]));
        for (const thread of rows) {
          const start = items.length;
          family(thread, 1, new Set(), true);
          for (let at = start; at < items.length; at += 1) {
            const item = items[at]!;
            if (item.kind === "row" || item.kind === "stub") item.bare = section;
          }
        }
      }
    }
  }
  if (divider) {
    const firstProject = items.findIndex((item) => item.kind === "project");
    if (firstProject > 0) items.splice(firstProject, 0, { kind: "divider", key: "groups-divider" });
  }
  markGuides(items);
  return items;
}

/**
 * Where the open thread is when a fold hides its row: every ancestor row still in the list, or, when they are all
 * folded away too, the folded section or project header it is under. Empty while its own row is in the list.
 */
export function hiddenActiveMarks(
  items: readonly Item[],
  active: string | null,
  threadOf: (id: string) => StoreThread | undefined,
  settled: Readonly<Record<string, number>>,
  filed?: Readonly<Record<string, FolderId>>,
): { rows: string[]; headers: string[] } {
  const none = { rows: [], headers: [] };
  const thread = active === null ? undefined : threadOf(active);
  if (!thread) return none;
  const rows = new Set<string>();
  for (const item of items) if (item.kind === "row") rows.add(item.id);
  if (rows.has(thread.id)) return none;
  const chain: StoreThread[] = [];
  const seen = new Set<string>([thread.id]);
  for (let parent = thread.parentThreadId ? threadOf(thread.parentThreadId) : undefined; parent && !seen.has(parent.id); parent = parent.parentThreadId ? threadOf(parent.parentThreadId) : undefined) {
    seen.add(parent.id);
    chain.push(parent);
  }
  const shown = chain.filter((parent) => rows.has(parent.id)).map((parent) => parent.id);
  if (shown.length > 0) return { rows: shown, headers: [] };
  const top = chain.at(-1) ?? thread;
  const folded = new Set([sectionFoldKey(thread.projectId, sectionOf(top, settled, filed)), projectFoldKey(thread.projectId)]);
  const headers = items.filter((item) => (item.kind === "section" || item.kind === "project") && item.folded && folded.has(item.foldKey)).map((item) => item.key);
  return { rows: [], headers };
}
