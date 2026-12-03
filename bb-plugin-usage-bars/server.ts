// bb-plugin-usage-bars — backend entry.
//
// Reads usage from BB's built-in usage plugin (`getUsage` on bb--provider-usage) and hands the page a trimmed copy,
// so the page bundle needs no schema library. It also tells pages when usage may have moved: the built-in marks its
// cache stale whenever a thread goes idle or fails, and this server signals once per burst of finished turns.
import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";

import { pickMachine } from "./src/model";
import { SETTINGS, STALE, USAGE_PLUGIN, type UsageMachine } from "./src/shared";

/** The built-in's answer, read loosely: only what the bars use, and anything unexpected is a provider without windows. */
const usageOutput = z.object({
  machines: z.array(
    z.object({
      id: z.string(),
      status: z.string(),
      error: z.string().nullable().optional(),
      providers: z.array(
        z.object({
          providerId: z.string(),
          displayName: z.string(),
          usage: z.unknown().optional(),
        }),
      ),
    }),
  ),
});

const okUsage = z.object({
  status: z.literal("ok"),
  windows: z.array(z.object({ label: z.string(), usedPercent: z.number(), resetsAt: z.string().nullable().optional() })),
});

const machineOutput: z.ZodType<UsageMachine[]> = z.array(
  z.object({
    id: z.string(),
    status: z.string(),
    error: z.string().nullable(),
    providers: z.array(
      z.object({
        providerId: z.string(),
        displayName: z.string(),
        windows: z.array(z.object({ label: z.string(), usedPercent: z.number(), resetsAt: z.string().nullable() })).nullable(),
      }),
    ),
  }),
);

export const rpcContract = defineRpcContract({
  usage: {
    input: z.object({ maxAgeMs: z.number().int().nonnegative(), chosenId: z.string().nullable(), threadHostId: z.string().nullable() }),
    output: z.object({ machines: machineOutput }),
  },
});

/** One signal once finished turns have been quiet this long, so the provider has counted the last of them. */
const SETTLE_MS = 10_000;
/** And no more than one signal this often. */
const SPACING_MS = 60_000;

type Answer = z.infer<typeof usageOutput>;

/** The built-in's answer, trimmed to what the bars use. */
function trim(answer: Answer): UsageMachine[] {
  return answer.machines.map((m) => ({
    id: m.id,
    status: m.status,
    error: m.error ?? null,
    providers: m.providers.map((p) => {
      const usage = okUsage.safeParse(p.usage);
      return {
        providerId: p.providerId,
        displayName: p.displayName,
        windows: usage.success ? usage.data.windows.map((w) => ({ label: w.label, usedPercent: w.usedPercent, resetsAt: w.resetsAt ?? null })) : null,
      };
    }),
  }));
}

export default async function plugin(bb: BbPluginApi) {
  bb.settings.define(SETTINGS);

  const getUsage = (input: { machineIds: string[] | null; providerIds: string[]; maxAgeMs: number }, signal: AbortSignal) =>
    bb.sdk.plugins.callRpc({ pluginId: USAGE_PLUGIN, method: "getUsage", input: { force: false, ...input }, outputSchema: usageOutput, signal });

  bb.rpc.register(rpcContract, {
    // As BB's card does: the built-in fetches only the providers it is asked for, so list first (cache only), then
    // ask for the picked machine's providers, which the built-in refreshes when older than `maxAgeMs`.
    usage: async ({ maxAgeMs, chosenId, threadHostId }, context) => {
      const signal = context.experimental_signal;
      const listed = await getUsage({ machineIds: null, providerIds: [], maxAgeMs }, signal);
      const machine = pickMachine(trim(listed), chosenId, threadHostId);
      const providerIds = [...new Set(machine?.providers.map((p) => p.providerId))];
      if (!machine || machine.status !== "connected" || providerIds.length === 0) return { machines: trim(listed) };
      return { machines: trim(await getUsage({ machineIds: [machine.id], providerIds, maxAgeMs }, signal)) };
    },
  });

  let settle: ReturnType<typeof setTimeout> | null = null;
  let last = 0;
  let lastFinish = 0;
  const fire = () => {
    // A turn finished since the timer was set: wait until the burst has been quiet for SETTLE_MS.
    const quiet = Date.now() - lastFinish;
    if (quiet < SETTLE_MS) {
      settle = setTimeout(fire, SETTLE_MS - quiet);
      return;
    }
    settle = null;
    last = Date.now();
    bb.realtime.publish(STALE, {});
  };
  const finished = () => {
    lastFinish = Date.now();
    if (settle !== null) return;
    settle = setTimeout(fire, Math.max(SETTLE_MS, last + SPACING_MS - Date.now()));
  };
  // A turn ended (the same two outcomes the built-in marks its cache stale on); archive, delete and cancel use nothing.
  bb.events.on("experimental_thread.settled", (event) => {
    if (event.outcome === "completed" || event.outcome === "failed") finished();
  });

  bb.onDispose(() => {
    if (settle !== null) clearTimeout(settle);
  });
}
