// What the list shows, as one flat array of items of equal height. Pure.
import { ALL_PROJECTS, DEFAULT_SECTIONS, type ActiveSort, type SavedState, type Section } from "./shared.ts";
import { isTasked, isWorking, needsYou, restsSettled, type StoreThread } from "./store.ts";

export type { Section };
export const SECTION_TITLES: Record<Section, string> = { pinned: "Pinned", active: "Active", settled: "Settled" };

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
  | { kind: "section"; key: string; foldKey: string; section: Section; edge?: string; edgeLive?: boolean; count: number; folded: boolean; foldedByDefault: boolean }
  | { kind: "row"; key: string; id: string; depth: number; foldKey: string | null; folded: boolean; bare?: Section; edge?: string; edgeLive?: boolean; settled?: boolean; kids?: number; rails?: string; more?: boolean; opens?: boolean }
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
export function statusWord(thread: Pick<StoreThread, "status" | "hasPendingInteraction" | "isUnread" | "updatedAt" | "activity">, now: number): { word: string; tone: "ask" | "work" | "task" | "fail" | "new" | "quiet" } {
  if (thread.hasPendingInteraction) return { word: "Needs you", tone: "ask" };
  if (isWorking(thread)) return { word: "Working", tone: "work" };
  if (thread.status === "error") return { word: "Failed", tone: "fail" };
  if (isTasked(thread)) return { word: "Tasks", tone: "task" };
  if (thread.isUnread) return { word: "Unread", tone: "new" };
  return { word: thread.updatedAt === undefined ? "" : ageLabel(thread.updatedAt, now), tone: "quiet" };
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
export function sectionOf(thread: StoreThread, settled: Readonly<Record<string, number>>): Section {
  if (thread.isPinned) return "pinned";
  if (isWorking(thread)) return "active";
  return restsSettled(thread, settled) ? "settled" : "active";
}

/** Only Settled can leave the list: Pinned and Active switched off keep their threads, without a header. */
export function placedIn(section: Section, off: readonly Section[]): Section | null {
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
  if (sort === "recent") return (a: StoreThread, b: StoreThread) => attention(b) - attention(a) || byNewest(a, b);
  if (sort === "waiting") return (a: StoreThread, b: StoreThread) => attention(a) - attention(b) || byNewest(a, b);
  if (sort === "created" || !saved?.length) return byNewest;
  const rank = new Map(saved.map((id, index) => [id, index]));
  return (a: StoreThread, b: StoreThread) => (rank.get(a.id) ?? -1) - (rank.get(b.id) ?? -1) || byNewest(a, b);
}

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

export function buildLayout(
  all: Iterable<StoreThread>,
  projects: readonly { id: string; name: string }[],
  saved: Pick<SavedState, "folds" | "superPins" | "settled"> & { projects: Omit<SavedState["projects"], "colors"> & Partial<Pick<SavedState["projects"], "colors">> } & Partial<Pick<SavedState, "order">>,
  { stubs = true, sort = "manual", needs = false, only = null, divider = false, countNested = false, superOn = true }: { superOn?: boolean; stubs?: boolean; sort?: ActiveSort; needs?: boolean; only?: ReadonlySet<string> | null; divider?: boolean; countNested?: boolean } = {},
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
  for (const [parentId, list] of children) list.sort(activeOrder("manual", saved.order?.[parentId]));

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

  /** A thread's full row and the family under it; a super-pinned one met below its top is a stub. */
  const family = (thread: StoreThread, depth: number, path: Set<string>) => {
    const kids = (children.get(thread.id) ?? []).filter((child) => !path.has(child.id));
    const foldKey = kids.length > 0 ? threadFoldKey(thread.id) : null;
    const folded = foldKey !== null && foldedAt(foldKey, true);
    items.push({ kind: "row", key: `r:${thread.id}`, id: thread.id, depth, foldKey, folded, ...edgeOf(thread.projectId), settled: restsSettled(thread, saved.settled), ...(foldKey ? (countNested ? summary(thread.id) : { kids: kids.length }) : null) });
    if (folded) return;
    const below = new Set(path).add(thread.id);
    for (const child of kids) {
      if (!superSet.has(child.id)) family(child, depth + 1, below);
      else if (stubs) items.push({ kind: "stub", key: `stub:${child.id}`, id: child.id, depth: depth + 1, ...edgeOf(child.projectId) });
    }
  };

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
    const config = saved.projects.sections[project.id] ?? saved.projects.sections[ALL_PROJECTS] ?? DEFAULT_SECTIONS;
    const bySection = new Map<Section, StoreThread[]>();
    let listed = 0;
    for (const thread of list) {
      if (!stubs && superSet.has(thread.id)) continue;
      const section = placedIn(sectionOf(thread, saved.settled), config.off);
      if (!section) continue;
      listed += 1;
      const rows = bySection.get(section);
      if (rows) rows.push(thread);
      else bySection.set(section, [thread]);
    }
    if (listed === 0) continue;
    const foldKey = projectFoldKey(project.id);
    const folded = foldedAt(foldKey, false);
    items.push({ kind: "project", key: foldKey, foldKey, projectId: project.id, title: project.name, color: saved.projects.colors?.[project.id] ?? null, ...edgeOf(project.id), count: listed, folded, foldedByDefault: false });
    if (folded) continue;
    const addRows = (rows: readonly StoreThread[]) => {
      for (const thread of rows) {
        if (superSet.has(thread.id)) items.push({ kind: "stub", key: `stub:${thread.id}`, id: thread.id, depth: 1, ...edgeOf(project.id) });
        else family(thread, 1, new Set());
      }
    };
    // Lists without a header come first, straight under the title, so their rows never read as part of a section above.
    const isBare = (section: Section) => section !== "settled" && config.off.includes(section);
    for (const section of [...config.order.filter(isBare), ...config.order.filter((section) => !isBare(section))]) {
      const rows = bySection.get(section);
      if (!rows) continue;
      rows.sort(section === "pinned" ? byPin : section === "active" ? activeOrder(sort, saved.order?.[project.id]) : byNewest);
      if (isBare(section)) {
        const start = items.length;
        addRows(rows);
        for (let at = start; at < items.length; at += 1) {
          const item = items[at]!;
          if (item.kind === "row" || item.kind === "stub") item.bare = section;
        }
        continue;
      }
      const key = sectionFoldKey(project.id, section);
      const foldedByDefault = config.folded.includes(section);
      const sectionFolded = foldedAt(key, foldedByDefault);
      items.push({ kind: "section", key, foldKey: key, section, ...edgeOf(project.id), count: rows.length, folded: sectionFolded, foldedByDefault });
      if (!sectionFolded) addRows(rows);
    }
  }
  if (divider) {
    const firstProject = items.findIndex((item) => item.kind === "project");
    if (firstProject > 0) items.splice(firstProject, 0, { kind: "divider", key: "groups-divider" });
  }
  markGuides(items);
  return items;
}
