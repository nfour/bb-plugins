// The page's one thread store, and the only way a component should read a thread it draws.
// Pass an id and read here. A thread object handed down as a prop is a copy from the parent's last render: a parent
// that does not re-render (a memoised list row, a notification) would keep showing the old status.
import { useSyncExternalStore } from "react";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { workingFacts } from "./hoverInfo";
import { createStore, isWorking } from "./store";

export const store = createStore<PluginSidebarThread>();

/** One thread, current on every change to it. */
export function useThread(id: string) {
  return useSyncExternalStore(
    (listener) => store.subscribeThread(id, listener),
    () => store.getThread(id),
  );
}

/** One thread's status icon name; a render only when that changes, not on every update to the thread. */
export function useThreadIndicator(id: string) {
  return useSyncExternalStore(
    (listener) => store.subscribeThread(id, listener),
    () => store.getThread(id)?.indicator,
  );
}

let factsVersion = -1;
let facts = workingFacts<PluginSidebarThread>([], isWorking);
const readFacts = () => {
  const version = store.getLayoutVersion();
  if (version !== factsVersion) {
    factsVersion = version;
    facts = workingFacts(store.threads(), isWorking);
  }
  return facts;
};

/** Which threads are on a working path and which projects have work. A thread starting or stopping moves the layout version, and every reader shares one pass. */
export const useWorkingFacts = () => useSyncExternalStore(store.subscribeLayout, readFacts);
