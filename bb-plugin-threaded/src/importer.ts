// The one-time import of BB Sidebar's settled threads and manual order. Pure: the backend reads the rows.

export type SidebarRow = { threadId: string; settledAt: number | null; override: string | null };
export type ImportThread = { id: string; projectId: string };
export type ImportPlan = {
  /** Every settle to add, as the reader's own: a rule must not take them back. */
  settled: Record<string, number>;
  /** Manual order for the projects that have none yet. */
  order: Record<string, string[]>;
  skipped: number;
};

export function planImport(
  rows: readonly SidebarRow[],
  orderedIds: readonly string[],
  threads: readonly ImportThread[],
  saved: { settled: Readonly<Record<string, number>>; order: Readonly<Record<string, readonly string[]>> },
): ImportPlan {
  const projectOf = new Map(threads.map((thread) => [thread.id, thread.projectId]));
  const settled: Record<string, number> = {};
  let skipped = 0;
  for (const { threadId, settledAt, override } of rows) {
    if (settledAt === null || !Number.isFinite(settledAt) || override === "active") continue;
    if (!projectOf.has(threadId)) skipped += 1;
    else if (saved.settled[threadId] === undefined) settled[threadId] = settledAt;
  }
  const order: Record<string, string[]> = {};
  for (const id of orderedIds) {
    const projectId = projectOf.get(id);
    if (projectId === undefined || saved.order[projectId]?.length) continue;
    (order[projectId] ??= []).push(id);
  }
  return { settled, order, skipped };
}
