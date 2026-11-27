// Threaded's entries in bb's thread menus, offered only while Threaded is the list on the page.
import { restsSettled } from "./store";
import { useSyncExternalStore } from "react";
import {
  experimental_THREAD_ACTION_GROUPS as GROUPS,
  useBbNavigate,
  useRpc,
  useSettings,
  type PluginThreadActionRegistration,
} from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { store } from "./threads";
import { setPanelOpen } from "./Panel";
import { parentCandidates } from "./parents";
import { folderOf, foldersOf, sendToFolder } from "./folders";
import { isFolderId } from "./shared";
import { readBoolean, type Change, type SavedState } from "./shared";

type Rpc = ReturnType<typeof useRpc<typeof rpcContract>>;
type Data = { rpc: Rpc; saved: SavedState };

const useData = (): Data => ({
  rpc: useRpc<typeof rpcContract>(),
  saved: useSyncExternalStore(store.subscribeSaved, store.getSaved),
});

/** Shown now, then saved. A failed write reloads what the backend holds. */
function write(rpc: Rpc, change: Change, send: () => Promise<unknown>) {
  store.apply(change);
  return send().then(
    () => undefined,
    () => rpc.call("state", {}).then(store.load, () => undefined),
  );
}

export const superPinAction: PluginThreadActionRegistration<Data> = {
  id: "super-pin",
  title: "Super Pin",
  icon: "Pin",
  group: GROUPS.organize,
  order: 10,
  useData,
  item: ({ thread, data: { rpc, saved } }) => {
    if (!store.listMounted() || !store.superOn()) return null;
    const on = !saved.superPins.includes(thread.id);
    return {
      label: on ? "Super Pin" : "Remove Super Pin",
      icon: "Pin",
      run: () => {
        const ids = on ? [...saved.superPins, thread.id] : saved.superPins.filter((id) => id !== thread.id);
        return write(rpc, { kind: "super", ids }, () => rpc.call("super_pin", { id: thread.id, on }));
      },
    };
  },
};

export const settleAction: PluginThreadActionRegistration<Data> = {
  id: "settle",
  title: "Settle",
  icon: "Archive",
  group: GROUPS.organize,
  order: 11,
  useData,
  item: ({ thread, data: { rpc, saved } }) => {
    if (!store.listMounted()) return null;
    const current = store.getThread(thread.id);
    const on = !(current ? restsSettled(current, saved.settled) : saved.settled[thread.id] !== undefined);
    return {
      label: on ? "Settle" : "Unsettle",
      icon: "Archive",
      run: () => write(rpc, { kind: "settle", id: thread.id, at: on ? Date.now() : null }, () => rpc.call("settle", { id: thread.id, on })),
    };
  },
};

const NO_PARENT = "__none";

export const parentAction: PluginThreadActionRegistration<{ rpc: Rpc }> = {
  id: "parent",
  title: "Move Under",
  icon: "ListView",
  group: GROUPS.organize,
  order: 12,
  useData: () => ({ rpc: useRpc<typeof rpcContract>() }),
  item: ({ thread, data: { rpc } }) => {
    if (!store.listMounted()) return null;
    const candidates = parentCandidates(store.threads(), thread.id);
    if (candidates.length === 0 && !thread.parentThreadId) return null;
    return {
      label: "Move Under",
      icon: "ListView",
      choices: {
        heading: "Move under",
        items: [
          { id: NO_PARENT, label: "No parent", selected: !thread.parentThreadId },
          ...candidates.map((candidate) => ({ id: candidate.id, label: candidate.title?.trim() || "Untitled", selected: candidate.id === thread.parentThreadId })),
        ],
      },
      run: ({ value }) => {
        if (!value) return;
        const parent = value === NO_PARENT ? null : value;
        if (parent === thread.parentThreadId) return;
        return rpc.call("move", { effects: [{ do: "parent", id: thread.id, parent }] }).then(() => undefined);
      },
    };
  },
};

const OUT_OF_FOLDER = "__out";

/** Send to Folder: the project's own folders, and a way back out. Offered only in projects that have folders. */
export const folderAction: PluginThreadActionRegistration<{ rpc: Rpc }> = {
  id: "folder",
  title: "Send to Folder",
  icon: "Folder",
  group: GROUPS.organize,
  order: 12,
  useData: () => ({ rpc: useRpc<typeof rpcContract>() }),
  item: ({ thread, data: { rpc } }) => {
    if (!store.listMounted()) return null;
    const folders = foldersOf(store, thread.projectId);
    if (folders.length === 0) return null;
    const current = folderOf(store, thread.id);
    return {
      label: "Send to Folder",
      icon: "Folder",
      choices: {
        heading: "Send to folder",
        items: [...folders.map((folder) => ({ id: folder.id, label: folder.name, selected: folder.id === current })), { id: OUT_OF_FOLDER, label: "Out of folder", selected: current === null }],
      },
      run: ({ value }) => {
        if (!value) return;
        const folder = value === OUT_OF_FOLDER ? null : isFolderId(value) ? value : undefined;
        if (folder === undefined) return;
        return sendToFolder(store, rpc, thread.id, folder);
      },
    };
  },
};

/** bb's own Copy link covers the link; these are the two values it does not. */
export const copyAction: PluginThreadActionRegistration<null> = {
  id: "copy",
  title: "Copy",
  icon: "Copy",
  group: GROUPS.organize,
  order: 13,
  useData: () => null,
  item: ({ thread }) => {
    if (!store.listMounted()) return null;
    const branch = store.getThread(thread.id)?.environment?.branchName;
    return {
      label: "Copy",
      icon: "Copy",
      choices: {
        heading: "Copy",
        items: [...(branch ? [{ id: "branch", label: "Branch", selected: false }] : []), { id: "id", label: "Thread ID", selected: false }],
      },
      run: ({ value }) => {
        const text = value === "branch" ? branch : value === "id" ? thread.id : null;
        if (text) return navigator.clipboard.writeText(text);
      },
    };
  },
};

const HOUR = 3_600_000;

export const limitAction: PluginThreadActionRegistration<{ rpc: Rpc }> = {
  id: "limit-continue",
  title: "Continue After Limit",
  icon: "Clock",
  group: GROUPS.organize,
  order: 14,
  useData: () => ({ rpc: useRpc<typeof rpcContract>() }),
  item: ({ thread, data: { rpc } }) => {
    if (!store.listMounted()) return null;
    const limit = store.getLimit(thread.id);
    if (!limit) return null;
    if (limit.continueId) return { label: "Cancel Scheduled Continue", icon: "Clock", run: () => rpc.call("limit_cancel", { id: thread.id }).then(() => undefined) };
    if (limit.retrying) return null;
    if (limit.resetsAt !== null) return { label: "Continue After Reset", icon: "Clock", run: () => rpc.call("limit_continue", { id: thread.id, at: null }).then(() => undefined) };
    return {
      label: "Continue In",
      icon: "Clock",
      choices: { heading: "Continue in", items: [1, 3, 5].map((hours) => ({ id: String(hours), label: `${hours} hour${hours === 1 ? "" : "s"}`, selected: false })) },
      run: ({ value }) => {
        if (!value) return;
        return rpc.call("limit_continue", { id: thread.id, at: Date.now() + Number(value) * HOUR }).then(() => undefined);
      },
    };
  },
};

const REFRESH = "__refresh";

export const portsAction: PluginThreadActionRegistration<{ rpc: Rpc; openUrl: (url: string) => boolean }> = {
  id: "ports",
  title: "Open Ports",
  icon: "Globe",
  group: GROUPS.organize,
  order: 15,
  useData: () => {
    const navigate = useBbNavigate();
    return { rpc: useRpc<typeof rpcContract>(), openUrl: navigate.openUrl };
  },
  item: ({ thread, data: { rpc, openUrl } }) => {
    if (!store.listMounted()) return null;
    const ports = store.getPorts(thread.id) ?? [];
    return {
      label: "Open Ports",
      icon: "Globe",
      choices: {
        heading: ports.length > 0 ? "Open in browser" : "No open ports",
        items: [...ports.map((item) => ({ id: String(item.port), label: `:${item.port} ${item.name}`, selected: false })), { id: REFRESH, label: "Look again", selected: false }],
      },
      run: ({ value }) => {
        if (!value) return;
        if (value === REFRESH) return rpc.call("ports_refresh", {}).then(() => undefined);
        openUrl(`http://localhost:${Number(value)}`);
      },
    };
  },
};

export const stopPortAction: PluginThreadActionRegistration<{ rpc: Rpc }> = {
  id: "stop-port",
  title: "Stop Port",
  icon: "Stop",
  group: GROUPS.organize,
  order: 16,
  useData: () => ({ rpc: useRpc<typeof rpcContract>() }),
  item: ({ thread, data: { rpc } }) => {
    if (!store.listMounted()) return null;
    const ports = (store.getPorts(thread.id) ?? []).filter((item) => item.pid !== null);
    if (ports.length === 0) return null;
    return {
      label: "Stop Port",
      icon: "Stop",
      choices: { heading: "Stop", items: ports.map((item) => ({ id: String(item.port), label: `:${item.port} ${item.name}`, selected: false })) },
      run: ({ value }) => {
        if (!value) return;
        return rpc.call("port_stop", { id: thread.id, port: Number(value) }).then(() => undefined);
      },
    };
  },
};

export const settingsAction: PluginThreadActionRegistration<{ showMenu: boolean }> = {
  id: "settings",
  title: "Threaded",
  icon: "ListView",
  group: GROUPS.settings,
  order: 102,
  useData: () => ({ showMenu: readBoolean(useSettings().values, "showMenu") }),
  item: ({ data }) => (store.listMounted() && data.showMenu ? { label: "Threaded", detail: "Show settings", icon: "ListView", run: () => setPanelOpen(true) } : null),
};
