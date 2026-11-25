// Which thread has which port. Scans only after an event or a request: idle, it does nothing.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { portContract } from "./portContract";
import { assignPorts, type FoundPort, type ThreadPort } from "./portScan";
import { PORTS_CHANNEL, type PortChange } from "./shared";

const SETTLE_MS = 1500;
const SCAN_GAP_MS = 10_000;
const PAGE = 200;
const SCAN_TIMEOUT = 20_000;

type Workspace = { id: string; hostId: string; path: string };
type Row = { id: string; environmentId: string | null; status: string };

export function createPorts(bb: BbPluginApi, enabled: () => Promise<boolean>) {
  const host = bb.hosts.experimental_client({ contract: portContract });
  const controller = new AbortController();
  const ports = new Map<string, ThreadPort[]>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let scanning = false;
  const unsupported = new Set<string>();
  let again = false;
  bb.onDispose(() => {
    controller.abort();
    if (timer) clearTimeout(timer);
    timer = null;
  });
  const signal = () => AbortSignal.any([controller.signal, AbortSignal.timeout(SCAN_TIMEOUT)]);

  const threads = async (): Promise<Row[]> => {
    const rows: Row[] = [];
    for (let offset = 0; ; offset += PAGE) {
      const page = await bb.sdk.threads.list({ archived: false, limit: PAGE, offset });
      for (const { id, environmentId, status } of page) rows.push({ id, environmentId, status });
      if (page.length < PAGE) return rows;
    }
  };
  const workspaces = async (): Promise<Workspace[]> => {
    const rows: Workspace[] = [];
    for (let offset = 0; ; offset += PAGE) {
      const page = await bb.sdk.environments.list({ status: "ready", limit: PAGE, offset });
      for (const { id, hostId, path } of page) if (path) rows.push({ id, hostId, path });
      if (page.length < PAGE) return rows;
    }
  };

  const publish = (id: string, next: ThreadPort[]) => {
    if (JSON.stringify(ports.get(id) ?? []) === JSON.stringify(next)) return;
    if (next.length > 0) ports.set(id, next);
    else ports.delete(id);
    bb.realtime.publish(PORTS_CHANNEL, { id, ports: next } satisfies PortChange);
  };

  const scan = async () => {
    const [rows, all] = await Promise.all([threads(), workspaces()]);
    const used = new Set(rows.map((row) => row.environmentId));
    const byHost = new Map<string, Workspace[]>();
    for (const workspace of all) {
      if (!used.has(workspace.id)) continue;
      const list = byHost.get(workspace.hostId);
      if (list) list.push(workspace);
      else byHost.set(workspace.hostId, [workspace]);
    }
    const found: FoundPort[] = [];
    const failed = new Set<string>();
    await Promise.all(
      [...byHost].map(async ([hostId, list]) => {
        // A machine that cannot list ports is asked once, not on every turn.
        if (unsupported.has(hostId)) return;
        try {
          const result = await host.call("scan", { roots: list.map(({ id, path }) => ({ environmentId: id, path })) }, { hostId, signal: signal() });
          found.push(...result.ports);
        } catch (error) {
          controller.signal.throwIfAborted();
          for (const { id } of list) failed.add(id);
          const message = error instanceof Error ? error.message : String(error);
          if (/needs macOS or Linux|ENOENT/.test(message)) {
            unsupported.add(hostId);
            bb.log.warn(`Ports are not shown for machine ${hostId}: ${message}`);
          } else bb.log.warn(`Port scan failed: ${message}`);
        }
      }),
    );
    const next = assignPorts(found, rows);
    const environment = new Map(rows.map((row) => [row.id, row.environmentId]));
    // A machine that gave no answer keeps what it last showed.
    for (const id of new Set([...ports.keys(), ...Object.keys(next)])) {
      const at = environment.get(id);
      if (at && failed.has(at)) continue;
      publish(id, next[id] ?? []);
    }
  };

  // Look Again during a scan waits for the scan that will include it, instead of answering at once.
  let current: Promise<void> = Promise.resolve();
  const runScan = (): Promise<void> => {
    if (scanning) {
      again = true;
      return current;
    }
    scanning = true;
    current = scanLoop();
    return current;
  };
  const scanLoop = async () => {
    try {
      do {
        again = false;
        if (await enabled()) await scan();
        else for (const id of [...ports.keys()]) publish(id, []);
      } while (again && !controller.signal.aborted);
    } catch (error) {
      if (!controller.signal.aborted) bb.log.warn(`Port scan failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      scanning = false;
    }
  };

  /** One scan for a burst of events. */
  // A burst of events is one scan, and scans are at least SCAN_GAP_MS apart while agents take turns.
  let lastScanAt = 0;
  const request = () => {
    if (timer || controller.signal.aborted) return;
    timer = setTimeout(() => {
      timer = null;
      lastScanAt = Date.now();
      void runScan();
    }, Math.max(SETTLE_MS, lastScanAt + SCAN_GAP_MS - Date.now()));
  };
  for (const event of ["thread.active", "thread.idle", "thread.failed", "thread.archived", "thread.deleted"] as const) bb.events.on(event, request);

  const target = async (threadId: string) => {
    const thread = await bb.sdk.threads.get({ threadId });
    if (!thread.environmentId) return null;
    const environment = await bb.sdk.environments.get({ environmentId: thread.environmentId });
    if (environment.status !== "ready" || !environment.path) return null;
    const rows = await threads();
    return {
      hostId: environment.hostId,
      root: { environmentId: environment.id, path: environment.path },
      sole: rows.filter((row) => row.environmentId === environment.id).length === 1,
    };
  };

  /** Stops one port the thread has now; returns whether a signal went out. */
  const stop = async (threadId: string, port: ThreadPort) => {
    if (port.pid === null || port.startedAt === null) return false;
    const where = await target(threadId);
    if (!where) return false;
    const { stopped } = await host.call("stop", { root: where.root, threadId, port: port.port, pid: port.pid, startedAt: port.startedAt, sole: where.sole }, { hostId: where.hostId, signal: signal() });
    return stopped;
  };

  /** What the thread itself started, looked up now rather than from the last scan. */
  const owned = async (threadId: string): Promise<ThreadPort[]> => {
    const where = await target(threadId);
    if (!where) return [];
    const { ports: found } = await host.call("scan", { roots: [where.root] }, { hostId: where.hostId, signal: signal() });
    return found
      .filter((port) => port.environmentId === where.root.environmentId && port.owner === threadId && port.pid !== null && port.startedAt !== null)
      .map(({ environmentId: _environmentId, owner: _owner, ...port }) => port);
  };

  return {
    owned,
    /** Never a port only the workspace points at: `sole` is off, so the host needs the thread's own marker. */
    stopOwned: async (threadId: string, port: ThreadPort) => {
      if (port.pid === null || port.startedAt === null) return false;
      const where = await target(threadId);
      if (!where) return false;
      const { stopped } = await host.call("stop", { root: where.root, threadId, port: port.port, pid: port.pid, startedAt: port.startedAt, sole: false }, { hostId: where.hostId, signal: signal() });
      return stopped;
    },
    rows: async () => {
      const [rows, all] = await Promise.all([threads(), workspaces()]);
      return { threads: rows.map((row) => ({ ...row, isArchived: false })), workspaces: all };
    },
    all: () => Object.fromEntries(ports),
    request,
    refresh: runScan,
    of: (id: string) => ports.get(id) ?? [],
    stop: async (threadId: string, portNumber: number) => {
      const port = ports.get(threadId)?.find((item) => item.port === portNumber);
      if (!port) throw new Error("That port is no longer open");
      if (port.pid === null) throw new Error("A docker port is stopped from docker");
      const stopped = await stop(threadId, port);
      if (!stopped) throw new Error("That port changed hands, so it was not stopped");
      request();
    },
  };
}
