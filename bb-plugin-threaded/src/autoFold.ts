// Auto Collapse: which projects fold because everything in them has been settled for a while. Pure.

export type FoldThread = {
  id: string;
  projectId: string;
  /** Running, waiting on a question, or holding queued or background work. */
  live: boolean;
  latestAttentionAt: number;
};

/**
 * `done` remembers, per project, the settle time it was last collapsed for. Reopening a project therefore sticks
 * until something in it is settled again and the wait passes once more.
 */
export function decideAutoFolds(threads: Iterable<FoldThread>, settled: Readonly<Record<string, number>>, done: Readonly<Record<string, number>>, hours: number, now: number) {
  const since = new Map<string, number | null>();
  for (const thread of threads) {
    const at = settled[thread.id];
    const rests = at !== undefined && !thread.live && thread.latestAttentionAt <= at;
    const before = since.get(thread.projectId);
    since.set(thread.projectId, !rests || before === null ? null : Math.max(before ?? 0, at));
  }
  const fold: string[] = [];
  const next: Record<string, number> = {};
  for (const [projectId, at] of since) {
    const last = done[projectId];
    if (at === null) continue;
    if (last === at) next[projectId] = last;
    else if (now - at >= hours * 3_600_000) {
      fold.push(projectId);
      next[projectId] = at;
    }
  }
  return { fold, done: next };
}
