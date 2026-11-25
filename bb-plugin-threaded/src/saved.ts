// Reading saved values, which are untrusted, and the one merge the backend does. Pure.
import { MAX_FOLDS, MAX_PINS, MAX_SETTLED, MAX_SUPER_PINS, SECTIONS, isColor, isFoldKey, isId, isPinnedSpot, type Change, type PinnedSpot, type SavedState, type Section, type SectionConfig } from "./shared.ts";

const strings = (value: unknown): string[] => (Array.isArray(value) ? [...new Set(value.filter((item): item is string => typeof item === "string"))] : []);

export const readFolds = (value: unknown): string[] => strings(value).filter(isFoldKey).slice(0, MAX_FOLDS);

export function readSettled(value: unknown): Record<string, number> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, number] => typeof entry[1] === "number" && Number.isFinite(entry[1])));
}

export function readProjects(value: unknown): SavedState["projects"] {
  if (typeof value !== "object" || value === null) return { order: [], omitted: [], sections: {}, colors: {} };
  const { order, omitted, sections, colors } = value as Record<string, unknown>;
  const configs: Record<string, SectionConfig> = {};
  if (typeof sections === "object" && sections !== null) {
    for (const [projectId, config] of Object.entries(sections)) {
      const read = readSectionConfig(config);
      if (isId(projectId) && read) configs[projectId] = read;
    }
  }
  const colorMap: Record<string, string> = {};
  if (typeof colors === "object" && colors !== null) {
    for (const [projectId, color] of Object.entries(colors)) if (isId(projectId) && isColor(color)) colorMap[projectId] = color;
  }
  return { order: strings(order), omitted: strings(omitted), sections: configs, colors: colorMap };
}

const sectionList = (value: unknown): Section[] => strings(value).filter((item): item is Section => (SECTIONS as readonly string[]).includes(item));

/** A saved section config, complete: a section missing from the order joins at the end. Null when it is not one. */
export function readSectionConfig(value: unknown): SectionConfig | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { order, off, folded } = value as Record<string, unknown>;
  if (!Array.isArray(order)) return null;
  const listed = sectionList(order);
  return { order: [...listed, ...SECTIONS.filter((section) => !listed.includes(section))], off: sectionList(off), folded: sectionList(folded) };
}

export const readOrder = strings;

/** `folds` with `key` in or out; the same array when nothing changes, so nothing is written. */
export function mergeFold(folds: readonly string[], key: string, on: boolean): readonly string[] {
  const has = folds.includes(key);
  if (has === on) return folds;
  if (!on) return folds.filter((item) => item !== key);
  // At the limit the oldest fold goes, so the newest click is never the one lost.
  return folds.length >= MAX_FOLDS ? [...folds.slice(folds.length - MAX_FOLDS + 1), key] : [...folds, key];
}

/** The folds with a parent thread open. A thread starts folded, so its saved key means open. */
export const expandParent = (folds: readonly string[], parentId: string) => mergeFold(folds, `t:${parentId}`, true);

/** The Super Pins with `id` added at the end or taken out; the same array when nothing changes. */
export function mergeSuper(ids: readonly string[], id: string, on: boolean): readonly string[] {
  const has = ids.includes(id);
  if (has === on) return ids;
  if (!on) return ids.filter((item) => item !== id);
  return ids.length >= MAX_SUPER_PINS ? ids : [...ids, id];
}

/** The settled map with `id` set or cleared. Past the limit the oldest settles are dropped: those threads only return to Active. */
export function mergeSettled(settled: Readonly<Record<string, number>>, id: string, at: number | null): Record<string, number> {
  const next = { ...settled };
  if (at === null) delete next[id];
  else next[id] = at;
  const entries = Object.entries(next);
  if (entries.length <= MAX_SETTLED) return next;
  return Object.fromEntries(entries.sort((a, b) => b[1] - a[1]).slice(0, MAX_SETTLED));
}

/** Saved kept cards: valid ones, one per key, at most `MAX_PINS`. */
export function readPins(value: unknown): PinnedSpot[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const pins: PinnedSpot[] = [];
  for (const item of value) {
    if (!isPinnedSpot(item) || seen.has(item.key)) continue;
    seen.add(item.key);
    pins.push({ key: item.key, x: item.x, y: item.y });
    if (pins.length === MAX_PINS) break;
  }
  return pins;
}

export const samePins = (a: readonly PinnedSpot[], b: readonly PinnedSpot[]) =>
  a.length === b.length && a.every((pin, index) => pin.key === b[index]!.key && pin.x === b[index]!.x && pin.y === b[index]!.y);

export function applyChange(state: SavedState, change: Change): SavedState {
  switch (change.kind) {
    case "pins":
      return samePins(state.pins, change.pins) ? state : { ...state, pins: change.pins };
    case "fold": {
      const folds = mergeFold(state.folds, change.key, change.on);
      return folds === state.folds ? state : { ...state, folds: folds as string[] };
    }
    case "super":
      return state.superPins.length === change.ids.length && state.superPins.every((id, index) => id === change.ids[index]) ? state : { ...state, superPins: change.ids };
    case "settle": {
      const superPins = change.at === null ? state.superPins : (mergeSuper(state.superPins, change.id, false) as string[]);
      if (state.settled[change.id] === (change.at ?? undefined) && superPins === state.superPins && !state.auto.includes(change.id)) return state;
      // Whatever the reader does to a thread by hand, it is theirs from then on.
      const auto = state.auto.includes(change.id) ? state.auto.filter((id) => id !== change.id) : state.auto;
      return { ...state, superPins, auto, settled: mergeSettled(state.settled, change.id, change.at) };
    }
    case "sections": {
      const sections = { ...state.projects.sections };
      if (change.value) sections[change.projectId] = change.value;
      else if (sections[change.projectId]) delete sections[change.projectId];
      else return state;
      return { ...state, projects: { ...state.projects, sections } };
    }
    case "order":
      return { ...state, order: { ...state.order, [change.projectId]: change.ids } };
    case "projectOrder":
      return { ...state, projects: { ...state.projects, order: change.ids } };
    case "policy":
      return { ...state, settled: change.settled, auto: change.auto };
    case "color": {
      const colors = { ...state.projects.colors };
      if (change.color) colors[change.projectId] = change.color;
      else delete colors[change.projectId];
      return { ...state, projects: { ...state.projects, colors } };
    }
    case "omitted":
      return { ...state, projects: { ...state.projects, omitted: change.ids } };
  }
}
