/**
 * The switches, named once for the server, the page and the thread menu. Import-free on purpose:
 * the page bundle reads these values, and importing a value from `server.ts` would pull the
 * server's SDK and zod into it. The box's look (numbers and text) is `look.ts`.
 */

/** The boolean settings; the panel and the settings page switch these. */
export const SETTING_KEYS = ["enabled", "streamAnimation"] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

/** What each setting is until the saved settings say otherwise. */
export const DEFAULTS: Record<SettingKey, boolean> = {
  enabled: true,
  streamAnimation: true,
};

/** The labels BB's settings page and the panel show. */
export const LABELS: Record<SettingKey, string> = {
  enabled: "Show the latest thinking in a box at the bottom",
  streamAnimation: "Fade in new words as the thinking streams",
};

/** What each setting does, in a line or two: the settings page and the settings panel both show these. */
export const HELP: Record<SettingKey, string> = {
  enabled:
    "While the agent works, its newest thought sits in a box under the \"Working...\" line at the bottom of the thread, with how long it took and how long ago it began. Capped in height; scrolls to its end as it grows. Off: the plugin does nothing.",
  streamAnimation: "In the box, the words that have just arrived fade in, left to right, instead of appearing at once. Off for people who ask their system for less motion.",
};

/** The panel's rows: a switch, and the settings that only act while it is on, nested under it. */
export const PANEL_LAYOUT: readonly { key: SettingKey; children: readonly SettingKey[] }[] = [{ key: "enabled", children: ["streamAnimation"] }];
