// An app overlay that renders nothing: it reads usage through our backend when refresh.ts says so, picks the machine
// and provider the way BB's own card does, and writes the bars to the store the icon draws from.
import { useEffect, useRef, useState } from "react";
import { experimental_useEnvironment, experimental_useThread, useBbContext, useRealtime, useRealtimeConnectionState, useRpc, useSettings } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { fillsOf, nextReset, pickMachine, pickProvider } from "./model.ts";
import { pageAway, Refresher } from "./refresh.ts";
import { FOOTER_ITEM, MACHINE_CHOICE_KEY, SETTINGS, STALE, type Layout, type UsageMachine, type UsageProvider } from "./shared.ts";
import { setDrawn } from "./store.ts";

/** BB's Provider usage footer button. */
const CARD_BUTTON = `[data-footer-item="${FOOTER_ITEM}"]`;
/** The header of BB's card, which is portaled out of the footer; present only while the card is open. */
const CARD_HEADER = "[data-provider-usage-header]";
/** How old an answer may be when BB's card opens or switches machine: the card's own figure. */
const CARD_MS = 2 * 60_000;

function readChoice(): string | null {
  try {
    return localStorage.getItem(MACHINE_CHOICE_KEY);
  } catch {
    return null;
  }
}

export function Usage() {
  const rpc = useRpc<typeof rpcContract>();
  const { threadId } = useBbContext();
  const layout: Layout = useSettings().values?.layout === "rows" ? "rows" : SETTINGS.layout.default;

  const [machines, setMachines] = useState<readonly UsageMachine[] | null>(null);
  const [choice, setChoice] = useState(readChoice);
  // The current thread's machine, from bb's own cache (no request for a thread the sidebar holds). While a switched-to
  // thread loads, the pick falls back to a connected machine, as BB's card does.
  const thread = experimental_useThread(threadId ?? "").thread;
  const environment = experimental_useEnvironment(thread?.environmentId ?? "").environment;
  const threadHost = environment?.host?.id ?? environment?.hostId ?? null;
  // The read runs outside React's renders, so it takes the current pick inputs from here.
  const pickInputs = useRef({ choice, threadHost });
  pickInputs.current = { choice, threadHost };
  const refresher = useRef<Refresher | null>(null);

  const pick = (list: readonly UsageMachine[]): UsageProvider | null => pickProvider(pickMachine(list, pickInputs.current.choice, pickInputs.current.threadHost));

  useEffect(() => {
    let disposed = false;
    const r = new Refresher({
      away: pageAway,
      now: () => Date.now(),
      read: async (maxAgeMs) => {
        const { choice: chosenId, threadHost: threadHostId } = pickInputs.current;
        const answer = await rpc.call("usage", { maxAgeMs, chosenId, threadHostId });
        if (disposed) return null;
        setMachines(answer.machines);
        const windows = pick(answer.machines)?.windows;
        return windows ? nextReset(windows, Date.now()) : null;
      },
    });
    refresher.current = r;
    const onVisibility = () => r.visibility();
    // A click on BB's button opens its card: read with the card's freshness. A click inside the card may pick another
    // machine (kept in localStorage, which sends no event within the page): look once the card has written it.
    const onClick = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      const onButton = event.target.closest(CARD_BUTTON) !== null;
      if (!onButton && document.querySelector(CARD_HEADER) === null) return;
      if (onButton) r.stale(CARD_MS);
      setTimeout(() => {
        const next = readChoice();
        if (next === pickInputs.current.choice) return;
        pickInputs.current = { ...pickInputs.current, choice: next };
        setChoice(next);
        r.stale(CARD_MS);
      }, 0);
    };
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("click", onClick, { capture: true });
    r.start();
    return () => {
      disposed = true;
      r.stop();
      refresher.current = null;
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("click", onClick, { capture: true });
    };
  }, [rpc]);

  useRealtime(STALE, () => refresher.current?.stale());

  // Signals are ephemeral: a turn that finished while the connection was down is read once it is back. The first
  // connection is not a reconnection (the start read covers it).
  const connection = useRealtimeConnectionState();
  const seenUp = useRef(false);
  const wasUp = useRef(false);
  useEffect(() => {
    const up = connection === "connected";
    if (up && !wasUp.current && seenUp.current) refresher.current?.stale();
    if (up) seenUp.current = true;
    wasUp.current = up;
  }, [connection]);


  useEffect(() => {
    const windows = machines === null ? null : pick(machines)?.windows;
    setDrawn(layout, windows ? fillsOf(windows, Date.now()) : []);
  }, [machines, choice, threadHost, layout]);

  return null;
}
