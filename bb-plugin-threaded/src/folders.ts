// Send to Folder, shared by the thread menu and the hover card: what filing a thread changes, shown at once and saved after.
import type { Effect } from "./drop";
import { restsSettled } from "./store";
import { changeOf } from "./drop";
import type { Folder, FolderId } from "./shared";
import type { Store } from "./store";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";

type Rpc = { call(method: "move", input: { effects: Effect[] }): Promise<unknown>; call(method: "state", input: Record<string, never>): Promise<unknown> };

/** The folders of a thread's project, in the order the reader gave them. */
export const foldersOf = (store: Store<PluginSidebarThread>, projectId: string): readonly Folder[] => store.getSaved().projects.folders?.[projectId] ?? [];

/** The folder a thread is in; a child follows its parent, so an older filing of its own does not count. */
export const folderOf = (store: Store<PluginSidebarThread>, id: string): FolderId | null => (store.getThread(id)?.parentThreadId ? null : store.getSaved().filed?.[id] ?? null);

/**
 * Into a folder: out of Pinned and Settled, which would show over it, and away from its parent, since only top-level
 * threads are filed. Null takes it out of its folder, back to Active.
 */
export function folderEffects(store: Store<PluginSidebarThread>, id: string, folder: FolderId | null): Effect[] {
  const thread = store.getThread(id);
  if (!thread) return [];
  const effects: Effect[] = [];
  if (folder) {
    if (thread.isPinned) effects.push({ do: "pin", id, on: false });
    if (restsSettled(thread, store.getSaved().settled)) effects.push({ do: "settle", id, on: false });
    if (thread.parentThreadId) effects.push({ do: "parent", id, parent: null });
  }
  if (folderOf(store, id) !== folder) effects.push({ do: "file", id, folder });
  return effects;
}

export function sendToFolder(store: Store<PluginSidebarThread>, rpc: Rpc, id: string, folder: FolderId | null) {
  const effects = folderEffects(store, id, folder);
  if (effects.length === 0) return Promise.resolve();
  const now = Date.now();
  for (const effect of effects) {
    const change = changeOf(effect, now);
    if (change) store.apply(change);
  }
  return rpc.call("move", { effects }).then(
    () => undefined,
    () => rpc.call("state", {}).then((state) => store.load(state as Parameters<typeof store.load>[0]), () => undefined),
  );
}

/** A folder icon for Act buttons and menus, drawn like the section icons. */
export const FOLDER_PATH = "M2 4.5a1 1 0 0 1 1-1h3l1.5 1.5H13a1 1 0 0 1 1 1V12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z";
