// What a project's hover card counts. Pure.
import { activityTimes, projectFadeKey } from "./fade.ts";
import { sectionOf } from "./layout.ts";
import { attentionKind, type StoreThread } from "./store.ts";

export type ProjectStats = { total: number; working: number; waiting: number; failed: number; tasks: number; unread: number; settled: number; lastActive: number | null };

export function projectStats(threads: Iterable<StoreThread>, projectId: string, settled: Readonly<Record<string, number>>, now: number): ProjectStats {
  const own = [...threads].filter((thread) => thread.projectId === projectId && !thread.isArchived && !thread.isHidden);
  const stats: ProjectStats = { total: own.length, working: 0, waiting: 0, failed: 0, tasks: 0, unread: 0, settled: 0, lastActive: activityTimes(own, now).get(projectFadeKey(projectId)) ?? null };
  for (const thread of own) {
    const kind = attentionKind(thread, settled);
    if (kind === "asking") stats.waiting += 1;
    else if (kind) stats[kind] += 1;
    if (sectionOf(thread, settled) === "settled") stats.settled += 1;
  }
  return stats;
}

/** A section list with one section moved, or the same list when it would leave the ends. */
export function moveSection<T>(order: readonly T[], index: number, by: -1 | 1): T[] {
  const next = [...order];
  const target = index + by;
  if (index < 0 || index >= next.length || target < 0 || target >= next.length) return next;
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item!);
  return next;
}
