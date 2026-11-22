// Which threads can become a thread's parent. Pure.

export type ParentThread = { id: string; projectId: string; parentThreadId: string | null; isArchived: boolean; isHidden: boolean; createdAt: number };

export const MAX_PARENT_CHOICES = 12;

/** The newest threads of its project, leaving out itself and its descendants; its current parent always stays listed. */
export function parentCandidates<T extends ParentThread>(all: Iterable<T>, id: string): T[] {
  const threads = [...all];
  const byId = new Map(threads.map((thread) => [thread.id, thread]));
  const self = byId.get(id);
  if (!self) return [];
  const below = (thread: T): boolean => {
    const seen = new Set<string>();
    for (let at: T | undefined = thread; at && !seen.has(at.id); at = at.parentThreadId ? byId.get(at.parentThreadId) : undefined) {
      if (at.id === id) return true;
      seen.add(at.id);
    }
    return false;
  };
  const open = threads
    .filter((thread) => thread.projectId === self.projectId && !thread.isArchived && !thread.isHidden && !below(thread))
    .sort((a, b) => b.createdAt - a.createdAt);
  const picked = open.slice(0, MAX_PARENT_CHOICES);
  const current = self.parentThreadId ? byId.get(self.parentThreadId) : undefined;
  if (current && !picked.includes(current)) picked[picked.length === MAX_PARENT_CHOICES ? MAX_PARENT_CHOICES - 1 : picked.length] = current;
  return picked;
}
