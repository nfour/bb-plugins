import {
  experimental_THREAD_ACTION_GROUPS as GROUPS,
  type PluginThreadActionRegistration,
} from "@get-bb/plugin-sdk/app";
import { useOptions, type Options } from "./options";
import { setPanelOpen } from "./panelState";

/** "Open thinking" in a thread's actions menu: opens the settings panel. The options are global; the menu is only where it is reached. */
export const threadMenu: PluginThreadActionRegistration<Options> = {
  id: "options",
  title: "Open thinking",
  icon: "AiBrain01",
  group: GROUPS.settings,
  order: 101,
  useData: useOptions,
  item: ({ data }) => (data.ready ? { label: "Open thinking", detail: data.enabled ? "On" : "Off", icon: "AiBrain01", run: () => setPanelOpen(true) } : null),
};
