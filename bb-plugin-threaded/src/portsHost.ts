// Runs on the machine that holds the workspaces. Only when asked: it has no timer.
import { execFile } from "node:child_process";
import { readFile, readlink, realpath } from "node:fs/promises";
import { platform } from "node:os";
import { promisify } from "node:util";
import { experimental_defineHostEntry } from "@get-bb/plugin-sdk/host";
import { portContract } from "./portContract";
import { isAgentParent, isAgentTool, isBbInternal, ownerIn, parseCommands, parseCwds, parseDockerPorts, parseListeners, rootOf, statParent, type FoundPort, type PortRoot } from "./portScan";

const exec = promisify(execFile);
const BATCH = 100;

async function run(command: string, args: string[], signal: AbortSignal): Promise<string> {
  try {
    return (await exec(command, args, { signal, timeout: 5000, maxBuffer: 8 * 1024 * 1024 })).stdout;
  } catch (error) {
    if (signal.aborted) throw error;
    const failure = error as { code?: unknown; stdout?: string };
    // lsof exits 1 for no matches and can report partial results.
    if (command === "lsof" && (failure.code === 1 || failure.stdout?.trim())) return failure.stdout ?? "";
    throw error;
  }
}

const quiet = async <T>(work: Promise<T>, signal: AbortSignal): Promise<T | undefined> => {
  try {
    return await work;
  } catch (error) {
    if (signal.aborted) throw error;
    return undefined; // The process exited between two reads.
  }
};

async function inBatches(pids: number[], read: (batch: string) => Promise<string | undefined>, parse: (output: string) => void) {
  for (let start = 0; start < pids.length; start += BATCH) {
    const output = await read(pids.slice(start, start + BATCH).join(","));
    if (output) parse(output);
  }
}

async function scanPorts(roots: PortRoot[], signal: AbortSignal): Promise<FoundPort[]> {
  if (roots.length === 0) return [];
  const linux = platform() === "linux";
  if (!linux && platform() !== "darwin") throw new Error("Port discovery needs macOS or Linux");
  const real = await Promise.all(roots.map(async (root) => ({ ...root, path: await realpath(root.path).catch(() => root.path) })));
  const listeners = parseListeners(await run("lsof", ["-nP", "+c", "0", "-iTCP", "-sTCP:LISTEN"], signal));
  const pids = [...new Set(listeners.map((listener) => listener.pid))];

  const commands = new Map<number, string>();
  await inBatches(pids, (batch) => quiet(run("ps", ["ww", "-p", batch, "-o", "pid=,args="], signal), signal), (output) => {
    for (const [pid, command] of parseCommands(output)) commands.set(pid, command);
  });

  const cwds = new Map<number, string>();
  if (linux) {
    await Promise.all(pids.map(async (pid) => {
      const cwd = await readlink(`/proc/${pid}/cwd`).catch(() => null);
      if (cwd) cwds.set(pid, cwd);
    }));
  } else {
    await inBatches(pids, (batch) => run("lsof", ["-a", "-p", batch, "-d", "cwd", "-Fn"], signal), (output) => {
      for (const [pid, cwd] of parseCwds(output)) cwds.set(pid, cwd);
    });
  }

  const candidates = listeners.filter((listener) => {
    const cwd = cwds.get(listener.pid);
    const command = commands.get(listener.pid);
    return cwd !== undefined && rootOf(cwd, real) !== null && !isBbInternal(listener.name, command) && !isAgentTool(command ?? "");
  });
  const candidatePids = [...new Set(candidates.map((listener) => listener.pid))];

  const parents = new Map<number, number>();
  if (linux) {
    await Promise.all(candidatePids.map(async (pid) => {
      const parent = statParent(await readFile(`/proc/${pid}/stat`, "utf8").catch(() => ""));
      if (parent !== undefined) parents.set(pid, parent);
    }));
  } else {
    await inBatches(candidatePids, (batch) => quiet(run("ps", ["-o", "pid=,ppid=", "-p", batch], signal), signal), (output) => {
      for (const [pid, value] of parseCommands(output)) parents.set(pid, Number(value));
    });
  }
  const unknown = [...new Set(parents.values())].filter((parent) => parent > 1 && !commands.has(parent));
  await inBatches(unknown, (batch) => quiet(run("ps", ["ww", "-p", batch, "-o", "pid=,args="], signal), signal), (output) => {
    for (const [pid, command] of parseCommands(output)) commands.set(pid, command);
  });
  // No parent, or a parent that cannot be named: listing it could put a stop on an agent. The next scan sees it.
  const allowed = (pid: number) => {
    const parent = parents.get(pid);
    if (parent === undefined) return false;
    if (parent <= 1) return true;
    const command = commands.get(parent);
    return command !== undefined && !isAgentParent(command);
  };

  const ownerOf = async (pid: number): Promise<string | null> => {
    if (linux) return ownerIn(await readFile(`/proc/${pid}/environ`, "utf8").catch(() => ""), "nul");
    const command = commands.get(pid)?.trim();
    const full = (await quiet(run("ps", ["eww", "-p", String(pid), "-o", "command="], signal), signal))?.trim();
    return command && full?.startsWith(`${command} `) ? ownerIn(full.slice(command.length + 1), "space") : null;
  };
  const details = new Map<number, Promise<{ owner: string | null; startedAt: string | null }>>();
  const detail = (pid: number) => {
    let read = details.get(pid);
    if (!read) {
      read = (async () => {
        const owner = await ownerOf(pid);
        const started = (await quiet(run("ps", ["-p", String(pid), "-o", "lstart="], signal), signal))?.trim();
        return { owner, startedAt: started && Number.isFinite(Date.parse(started)) ? started : null };
      })();
      details.set(pid, read);
    }
    return read;
  };

  const found = new Map<string, FoundPort>();
  const add = (cwd: string, port: Omit<FoundPort, "environmentId">) => {
    const root = rootOf(cwd, real);
    if (!root) return;
    // Several bb environments can be one checkout.
    for (const same of real.filter((item) => item.path === root.path)) {
      const key = `${same.environmentId}:${port.port}`;
      if (!found.has(key)) found.set(key, { environmentId: same.environmentId, ...port });
    }
  };
  for (const listener of candidates) {
    if (!allowed(listener.pid)) continue;
    add(cwds.get(listener.pid)!, { port: listener.port, pid: listener.pid, name: listener.name, ...(await detail(listener.pid)) });
  }

  // Docker is optional: without it the process listeners still stand.
  const docker = await quiet(run("docker", ["ps", "--format", '{{.Names}}\t{{.Ports}}\t{{.Label "com.docker.compose.project.working_dir"}}'], signal), signal);
  for (const line of docker?.split("\n") ?? []) {
    const [name, ports, dir] = line.split("\t");
    if (!name || !dir?.trim()) continue;
    const cwd = await realpath(dir.trim()).catch(() => dir.trim());
    for (const port of parseDockerPorts(ports ?? "")) add(cwd, { port, pid: null, name, owner: null, startedAt: null });
  }
  return [...found.values()];
}

export default experimental_defineHostEntry({
  contract: portContract,
  handlers: {
    scan: async ({ roots }, { signal }) => ({ ports: await scanPorts(roots, signal) }),
    /** Looks again right before the signal: a pid alone can have become someone else's process. */
    stop: async ({ root, threadId, port, pid, startedAt, sole }, { signal }) => {
      const now = await scanPorts([root], signal);
      const same = now.find((item) => item.environmentId === root.environmentId && item.port === port && item.pid === pid && item.startedAt === startedAt);
      if (!same || !(same.owner === threadId || (same.owner === null && sole))) return { stopped: false };
      signal.throwIfAborted();
      process.kill(pid, "SIGTERM");
      return { stopped: true };
    },
  },
});
