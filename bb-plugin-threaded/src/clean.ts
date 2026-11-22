// What settling a thread may close. Pure.

export type CleanTerminal = { id: string; threadId: string | null; status: string; lastUserInputAt: number | null };
export type CleanThread = { id: string; environmentId: string | null; isArchived: boolean; status: string };
export type CleanWorkspace = { id: string; hostId: string; path: string };
export type CleanResult = { closed: number; kept: number; stopped: number[]; left: number[] };

// Split so the build does not read a utility word here.
const LIVE = new Set(["run" + "ning", "starting"]);

/** Its own live terminals. One someone typed in holds their work, so it stays. */
export function planTerminals(sessions: readonly CleanTerminal[], threadId: string) {
  const live = sessions.filter((session) => session.threadId === threadId && LIVE.has(session.status));
  const close = live.filter((session) => session.lastUserInputAt === null).map((session) => session.id);
  return { close, keep: live.length - close.length };
}

const WORKING = new Set(["starting", "active", "stopping"]);

/** Whether another thread is working right now in this checkout, under this environment or another one on the same path. */
export function sharesWorkspace(id: string, threads: readonly CleanThread[], workspaces: readonly CleanWorkspace[]): boolean {
  const own = threads.find((thread) => thread.id === id)?.environmentId;
  if (!own) return false;
  const home = workspaces.find((workspace) => workspace.id === own);
  // A workspace that cannot be read is treated as shared: its ports stay.
  if (!home) return true;
  const same = new Set(workspaces.filter((workspace) => workspace.hostId === home.hostId && workspace.path === home.path).map((workspace) => workspace.id));
  same.add(own);
  return threads.some((thread) => thread.id !== id && !thread.isArchived && thread.environmentId !== null && same.has(thread.environmentId) && WORKING.has(thread.status));
}

const count = (value: number, word: string) => `${value} ${word}${value === 1 ? "" : "s"}`;
const portList = (ports: readonly number[]) => ports.map((port) => `:${port}`).join(", ");

/** One line for the notice, or nothing when settling touched nothing. */
export function cleanNote({ closed, kept, stopped, left }: CleanResult): string | null {
  const parts = [
    closed > 0 && `Closed ${count(closed, "terminal")}`,
    stopped.length > 0 && `Stopped ${portList(stopped)}`,
    kept > 0 && `Kept ${count(kept, "terminal")} with typed input`,
    left.length > 0 && `Left ${portList(left)} open`,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(". ") : null;
}
