// Which threads a search keeps. Pure.

type Searchable = {
  id: string;
  projectId: string;
  parentThreadId: string | null;
  displayTitle: string;
  environment?: { branchName?: string | null; name?: string | null } | null;
};

/** Every word must appear in the title, branch or project name. A blank search keeps everything (null). */
export function searchIds<T extends Searchable>(threads: Iterable<T>, projects: readonly { id: string; name: string }[], query: string): Set<string> | null {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  const names = new Map(projects.map((project) => [project.id, project.name]));
  const byId = new Map<string, T>();
  for (const thread of threads) byId.set(thread.id, thread);
  const kept = new Set<string>();
  for (const thread of byId.values()) {
    const text = [thread.displayTitle, thread.environment?.branchName, thread.environment?.name, names.get(thread.projectId)].filter(Boolean).join(" ").toLowerCase();
    if (!words.every((word) => text.includes(word))) continue;
    // Its parents stay too, so it is still seen where it lives.
    let at: T | undefined = thread;
    while (at && !kept.has(at.id)) {
      kept.add(at.id);
      at = at.parentThreadId ? byId.get(at.parentThreadId) : undefined;
    }
  }
  return kept;
}
