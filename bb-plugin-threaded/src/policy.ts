// Auto-settle: which top-level threads a pass settles or brings back. Pure. The rules follow BB Sidebar's
// `auto-settle.ts` (MIT): an unknown pull request keeps a thread where it is, and open work is never settled.

export type PolicyThread = {
  id: string;
  parentThreadId: string | null;
  isPinned: boolean;
  /** Running, waiting on a question or holding queued work. */
  live: boolean;
  createdAt: number;
  updatedAt: number;
  latestAttentionAt: number;
  environmentId: string | null;
};

export type PolicyPullRequest = { outcome: "absent" } | { outcome: "unknown" } | { outcome: "available"; state: "draft" | "open" | "merged" | "closed"; updatedAt: number };

export type PolicyRules = { onMerge: boolean; afterDays: number | null };

export type PolicyState = {
  settled: Readonly<Record<string, number>>;
  /** Settled by a rule, not by the reader. */
  auto: readonly string[];
  /** When the reader last brought a thread back: no rule settles it again until something newer happens. */
  kept: Readonly<Record<string, number>>;
  superPins: readonly string[];
};

const DAY = 24 * 60 * 60 * 1000;

const activityOf = (thread: PolicyThread) => Math.max(thread.createdAt, thread.updatedAt, thread.latestAttentionAt);

function wantsSettled(thread: PolicyThread, pullRequest: PolicyPullRequest, rules: PolicyRules, now: number): boolean | null {
  if (pullRequest.outcome === "unknown") return null;
  const activity = activityOf(thread);
  if (pullRequest.outcome === "available") {
    if (pullRequest.state === "open" || pullRequest.state === "draft") return false;
    if (rules.onMerge) {
      // A bad date is not evidence that the pull request finished after the last work.
      if (Number.isNaN(pullRequest.updatedAt)) return null;
      if (pullRequest.updatedAt >= activity) return true;
    }
  }
  return rules.afterDays !== null && activity < now - rules.afterDays * DAY;
}

/**
 * One pass over the top-level threads; children follow their parent. A thread a rule settled is decided again
 * only when `recheck` says the rules changed, or when it can no longer stay settled.
 */
export function decidePolicy(
  threads: readonly PolicyThread[],
  state: PolicyState,
  pullRequests: ReadonlyMap<string, PolicyPullRequest>,
  rules: PolicyRules,
  now: number,
  recheck: boolean,
): { settle: string[]; unsettle: string[] } {
  const known = new Set(threads.map((thread) => thread.id));
  const children = new Map<string, PolicyThread[]>();
  for (const thread of threads) {
    if (thread.parentThreadId === null || !known.has(thread.parentThreadId)) continue;
    const list = children.get(thread.parentThreadId);
    if (list) list.push(thread);
    else children.set(thread.parentThreadId, [thread]);
  }
  const treeIsLive = (thread: PolicyThread, seen: Set<string>): boolean => {
    if (thread.live) return true;
    seen.add(thread.id);
    return (children.get(thread.id) ?? []).some((child) => !seen.has(child.id) && treeIsLive(child, seen));
  };

  const auto = new Set(state.auto);
  const superPins = new Set(state.superPins);
  const settle: string[] = [];
  const unsettle: string[] = [];
  for (const thread of threads) {
    if (thread.parentThreadId !== null && known.has(thread.parentThreadId)) continue;
    const { id } = thread;
    const isSettled = state.settled[id] !== undefined;
    const byRule = isSettled && auto.has(id);
    if (isSettled && !byRule) continue;
    if (thread.isPinned || superPins.has(id) || treeIsLive(thread, new Set())) {
      if (byRule) unsettle.push(id);
      continue;
    }
    if (byRule && !recheck) continue;
    const kept = state.kept[id];
    if (!byRule && kept !== undefined && kept >= activityOf(thread)) continue;
    const pullRequest: PolicyPullRequest = thread.environmentId === null ? { outcome: "absent" } : (pullRequests.get(thread.environmentId) ?? { outcome: "unknown" });
    const wanted = wantsSettled(thread, pullRequest, rules, now);
    if (wanted === null || wanted === byRule) continue;
    (wanted ? settle : unsettle).push(id);
  }
  return { settle, unsettle };
}

/** A pull request row from bb's GitHub plugin, which this code does not control. */
export function readPullRequest(value: unknown): PolicyPullRequest {
  if (typeof value !== "object" || value === null) return { outcome: "unknown" };
  const row = value as { outcome?: unknown; pullRequest?: { state?: unknown; updatedAt?: unknown } };
  if (row.outcome === "absent") return { outcome: "absent" };
  if (row.outcome !== "available") return { outcome: "unknown" };
  const state = row.pullRequest?.state;
  if (state !== "draft" && state !== "open" && state !== "merged" && state !== "closed") return { outcome: "unknown" };
  return { outcome: "available", state, updatedAt: typeof row.pullRequest?.updatedAt === "string" ? Date.parse(row.pullRequest.updatedAt) : Number.NaN };
}
