// What the backend asks the host for. Shared by both, with no validation library.
import type { FoundPort, PortRoot } from "./portScan";
import { record, schema, trusted } from "./schema";

const MAX_ROOTS = 2000;

const readRoot = (value: unknown): PortRoot => {
  const { environmentId, path } = record(value);
  if (typeof environmentId !== "string" || typeof path !== "string" || !path.startsWith("/")) throw new Error("Expected a workspace");
  return { environmentId, path };
};

export const portContract = {
  scan: {
    input: schema((value) => {
      const { roots } = record(value);
      if (!Array.isArray(roots) || roots.length > MAX_ROOTS) throw new Error("Expected workspaces");
      return { roots: roots.map(readRoot) };
    }),
    output: trusted<{ ports: FoundPort[] }>(),
  },
  stop: {
    input: schema((value) => {
      const { root, threadId, port, pid, startedAt, sole } = record(value);
      if (typeof threadId !== "string" || !Number.isInteger(port) || !Number.isInteger(pid) || (pid as number) <= 1 || typeof startedAt !== "string" || typeof sole !== "boolean") throw new Error("Expected a port to stop");
      return { root: readRoot(root), threadId, port: port as number, pid: pid as number, startedAt, sole };
    }),
    output: trusted<{ stopped: boolean }>(),
  },
};
