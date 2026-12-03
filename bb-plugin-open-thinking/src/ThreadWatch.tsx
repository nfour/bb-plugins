import { useEffect } from "react";
import { experimental_useThread as useThread } from "@get-bb/plugin-sdk/app";
import { isWorking } from "./model";

/**
 * Reports whether one thread on the page is working, and `null` once it is gone. bb reads a thread its sidebar
 * holds with no request and keeps it current, so the plugin does no reading or retrying of its own. Draws nothing.
 */
export function ThreadWatch({ id, report }: { id: string; report(id: string, working: boolean | null): void }) {
  const state = useThread(id);
  const working = state.status === "ready" ? isWorking(state.thread.status) : null;
  useEffect(() => {
    report(id, working);
    return () => report(id, null);
  }, [id, working, report]);
  return null;
}
