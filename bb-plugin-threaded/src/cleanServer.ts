// After a settle by hand: closes the thread's terminals and stops the ports it started.
// Reads the thread again before each step, because any of them can wait on a machine.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { cleanNote, planTerminals, sharesWorkspace, type CleanResult } from "./clean";
import type { createPorts } from "./portsServer";
import { CLEAN_CHANNEL, type CleanNotice } from "./shared";

const BUSY = new Set(["starting", "active", "stopping"]);

export function createClean(bb: BbPluginApi, ports: ReturnType<typeof createPorts>, read: { enabled: () => Promise<boolean>; settled: () => Promise<Record<string, number>> }) {
  const cleaning = new Set<string>();

  const stillQuiet = async (id: string) => {
    const [thread, settled] = await Promise.all([bb.sdk.threads.get({ threadId: id }), read.settled()]);
    return settled[id] !== undefined && thread.pinnedAt === null && thread.archivedAt === null && !BUSY.has(thread.status);
  };

  const clean = async (id: string): Promise<CleanResult> => {
    const result: CleanResult = { closed: 0, kept: 0, stopped: [], left: [] };
    if (!(await stillQuiet(id))) return result;

    const { sessions } = await bb.sdk.terminals.list({ scope: { kind: "thread", threadId: id } });
    const plan = planTerminals(sessions, id);
    result.kept = plan.keep;
    for (const terminalId of plan.close) {
      if (!(await stillQuiet(id))) return result;
      try {
        // "if-clean": a terminal someone typed in since the list stays.
        await bb.sdk.terminals.close({ terminalId, mode: "if-clean" });
        result.closed += 1;
      } catch {
        result.kept += 1;
      }
    }

    const owned = await ports.owned(id);
    if (owned.length === 0) return result;
    const { threads, workspaces } = await ports.rows();
    if (sharesWorkspace(id, threads, workspaces)) {
      result.left = owned.map((port) => port.port);
      return result;
    }
    for (const port of owned) {
      if (!(await stillQuiet(id))) {
        result.left.push(port.port);
        continue;
      }
      const stopped = await ports.stopOwned(id, port).catch(() => false);
      (stopped ? result.stopped : result.left).push(port.port);
    }
    if (result.stopped.length > 0) ports.request();
    return result;
  };

  return {
    /** Never holds up the settle, and a failure here never undoes it. */
    after(id: string) {
      if (cleaning.has(id)) return;
      cleaning.add(id);
      void (async () => {
        try {
          if (!(await read.enabled())) return;
          const note = cleanNote(await clean(id));
          if (note) bb.realtime.publish(CLEAN_CHANNEL, { id, note } satisfies CleanNotice);
        } catch (error) {
          bb.log.warn(`Clean on settle failed: ${error instanceof Error ? error.message : String(error)}`);
        } finally {
          cleaning.delete(id);
        }
      })();
    },
  };
}
