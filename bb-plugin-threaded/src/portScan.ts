// Reads what the system says is listening, and whose it is. Pure.
// The listener, docker and process parsing is adapted from BB Sidebar (MIT), itself adapted from bb-plugin-worktree-ports.

export type PortRoot = { environmentId: string; path: string };
export type Listener = { pid: number; name: string; port: number };
export type FoundPort = {
  environmentId: string;
  port: number;
  /** Null for a docker port: it has no process here to stop. */
  pid: number | null;
  name: string;
  owner: string | null;
  startedAt: string | null;
};
export type ThreadPort = Omit<FoundPort, "environmentId" | "owner">;

const addressPort = (value: string): number | null => {
  const match = /^(?:\[[^\]]+\]|[^:]+):(\d+)$/.exec(value);
  const port = match ? Number(match[1]) : 0;
  return Number.isInteger(port) && port >= 1 && port <= 65535 ? port : null;
};

/** `lsof -nP -iTCP -sTCP:LISTEN` columns; lsof writes a space in COMMAND as \x20. */
export function parseListeners(output: string): Listener[] {
  const found: Listener[] = [];
  for (const line of output.split("\n").slice(1)) {
    const columns = line.trim().split(/\s+/);
    if (columns.length < 9) continue;
    const pid = Number(columns[1]);
    const port = addressPort(columns[columns.length - 2]!);
    if (!Number.isInteger(pid) || port === null) continue;
    found.push({ pid, port, name: columns[0]!.replace(/\\x([0-9a-f]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16))) });
  }
  return found;
}

/** `lsof -a -p <pids> -d cwd -Fn`: `p<pid>`, then `n<path>`. */
export function parseCwds(output: string): Map<number, string> {
  const cwds = new Map<number, string>();
  let pid: number | null = null;
  for (const line of output.split("\n")) {
    if (line.startsWith("p")) pid = Number(line.slice(1)) || null;
    else if (line.startsWith("n") && pid !== null && !cwds.has(pid)) cwds.set(pid, line.slice(1));
  }
  return cwds;
}

/** `ps -o pid=,args=` rows. */
export function parseCommands(output: string): Map<number, string> {
  const commands = new Map<number, string>();
  for (const line of output.split("\n")) {
    const match = /^\s*(\d+)\s+(.+)$/.exec(line);
    if (match) commands.set(Number(match[1]), match[2]!);
  }
  return commands;
}

/** Published TCP ports of `0.0.0.0:21785->6379/tcp, [::]:21785->6379/tcp`; the two families are one port. */
export function parseDockerPorts(value: string): number[] {
  const ports = new Set<number>();
  for (const entry of value.split(",")) {
    const arrow = entry.indexOf("->");
    if (arrow < 0 || !entry.trim().endsWith("/tcp")) continue;
    const port = addressPort(entry.slice(0, arrow).trim());
    if (port !== null) ports.add(port);
  }
  return [...ports];
}

/** The deepest root holding a path. */
export function rootOf(path: string, roots: readonly PortRoot[]): PortRoot | null {
  let best: PortRoot | null = null;
  for (const root of roots) {
    if (path !== root.path && !path.startsWith(`${root.path.replace(/\/+$/, "")}/`)) continue;
    if (!best || root.path.length > best.path.length) best = root;
  }
  return best;
}

/** bb's own processes, never everything bb started. */
export function isBbInternal(name: string, command = ""): boolean {
  if (/[/\\]bb-app[/\\](?:host-daemon|server)[/\\]dist[/\\]/.test(command)) return true;
  if (/[/\\]bb-(?:provider-bridge|plugin-host)-worker\.mjs(?:\s|$)/.test(command)) return true;
  if (!/^bb(?: nightly| beta| helper(?: \([^)]+\))?)?$/i.test(name)) return false;
  if (!command) return true;
  const executable = /^.*?[/\\]Contents[/\\]MacOS[/\\]bb(?: Nightly| Beta)?(?=\s|$)/i.exec(command)?.[0];
  const args = executable ? command.slice(executable.length).trim() : command.replace(/^\S+\s*/, "").trim();
  return !args || args.startsWith("--type=");
}

/** A thread's agent is the direct child of a bridge worker; what the agent starts is not. */
export const isAgentParent = (command: string) => /[/\\]bb-provider-bridge-worker\.mjs(?:\s|$)/.test(command);

/** Tools an agent session depends on. They inherit the thread's marker but are not its dev servers, so they are never listed or stopped. */
export const isAgentTool = (command: string) => /[/\\]billion-context[/\\]/.test(command);

/** The parent pid in `/proc/<pid>/stat`; the name in parentheses can hold spaces and parentheses. */
export function statParent(stat: string): number | undefined {
  const end = stat.lastIndexOf(")");
  if (end < 0) return undefined;
  const match = /^\s+\S+\s+(\d+)\s/.exec(stat.slice(end + 1));
  return match ? Number(match[1]) : undefined;
}

/** Only bb's thread marker is read out of a process environment; nothing else is kept or logged. */
export function ownerIn(environment: string, separator: "nul" | "space"): string | null {
  const values = environment.split(separator === "nul" ? "\0" : /\s+/).filter((entry) => entry.startsWith("BB_THREAD_ID="));
  if (values.length !== 1) return null;
  const value = values[0]!.slice("BB_THREAD_ID=".length);
  return /^thr_[a-zA-Z0-9_-]+$/.test(value) ? value : null;
}

/** A port belongs to the thread that started it, or to the only thread in its workspace. */
export function assignPorts(found: readonly FoundPort[], threads: readonly { id: string; environmentId: string | null }[]): Record<string, ThreadPort[]> {
  const inEnvironment = new Map<string, string[]>();
  for (const thread of threads) {
    if (!thread.environmentId) continue;
    const ids = inEnvironment.get(thread.environmentId);
    if (ids) ids.push(thread.id);
    else inEnvironment.set(thread.environmentId, [thread.id]);
  }
  const result: Record<string, ThreadPort[]> = {};
  for (const { environmentId, owner, ...port } of found) {
    const ids = inEnvironment.get(environmentId) ?? [];
    const id = owner && ids.includes(owner) ? owner : !owner && ids.length === 1 ? ids[0]! : null;
    if (id && !result[id]?.some((item) => item.port === port.port)) (result[id] ??= []).push(port);
  }
  for (const list of Object.values(result)) list.sort((a, b) => a.port - b.port);
  return result;
}
