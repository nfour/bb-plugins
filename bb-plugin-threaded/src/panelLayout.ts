// Where each setting sits in the panel, and what the find box matches. Pure.
import { SETTINGS, TEXT_TARGETS } from "./shared.ts";

export type SettingKey = keyof typeof SETTINGS;

export type PanelGroup = {
  id: string;
  title: string;
  keys: readonly SettingKey[];
  /** What the find box should also match, for a group whose controls are not settings. */
  words?: string;
  closed?: boolean;
};

const textKeys = Object.values(TEXT_TARGETS).flatMap((target) => Object.values(target)) as SettingKey[];

export const PANEL = [
  {
    tab: "Layout",
    groups: [
      { id: "rows", title: "Rows", keys: ["density", "rowHeight", "indent"] },
      { id: "sections", title: "Sections", keys: ["activeSort", "needsYou", "superStubs"], words: "per project order pinned working active settled folded off" },
      { id: "long", title: "Long Lists", keys: ["capSections", "capUnit", "capView", "capPixels", "capChildren", "capChildUnit", "capChildView", "capChildPixels", "stickWorking"] },
      { id: "search", title: "Search", keys: ["searchBox", "searchPlace"] },
      { id: "row", title: "On Each Row", keys: ["projectIcons", "sectionNames", "showCounts", "rowButtons", "showPorts", "showMenu"] },
    ],
  },
  {
    tab: "Appearance",
    groups: [
      { id: "text", title: "Text", keys: textKeys, words: "project section thread title font colour color weight case" },
      { id: "fade", title: "Activity Fade", keys: ["activityFade", "fadeColor", "fadeHours"] },
      { id: "guides", title: "Guide Lines", keys: ["guideLines", "phaseLines"] },
      { id: "motion", title: "Motion", keys: ["foldMotion"] },
    ],
  },
  {
    tab: "Hover Card",
    groups: [
      { id: "opening", title: "Opening", keys: ["hoverCard", "hoverProjects", "hoverDelay", "hoverWidth"] },
      { id: "content", title: "Card Content", keys: ["hoverActions", "hoverTimes", "hoverLocation", "hoverAgent", "hoverChanges", "hoverFamily", "hoverPorts"] },
      { id: "timeline", title: "Timeline", keys: ["hoverReply", "hoverMessages", "hoverMessagesHeight", "hoverMessageLines", "hoverMessageTip"] },
      { id: "kept", title: "Composer And Kept Cards", keys: ["hoverComposer", "hoverAbovePins"] },
    ],
  },
  {
    tab: "Automation",
    groups: [{ id: "settling", title: "Settling", keys: ["cleanOnSettle", "autoSettleMerged", "autoSettleQuiet", "autoSettleDays"] }],
  },
  {
    tab: "Data",
    groups: [
      { id: "projects", title: "Projects", keys: [], words: "colour color rename remove show manage" },
      { id: "import", title: "Import", keys: [], words: "bb sidebar settled order" },
      { id: "reset", title: "Reset", keys: [], words: "defaults everything" },
    ],
  },
] as const satisfies readonly { tab: string; groups: readonly PanelGroup[] }[];

export type PanelTab = (typeof PANEL)[number]["tab"];
export type GroupId = (typeof PANEL)[number]["groups"][number]["id"];
export const PANEL_TABS = PANEL.map((page) => page.tab) as PanelTab[];

const wordsOf = (query: string) => query.toLowerCase().split(/\s+/).filter(Boolean);
const hasAll = (haystack: string, words: readonly string[]) => words.every((word) => haystack.includes(word));
const keyText = (key: SettingKey) => {
  const { label, short, hint } = SETTINGS[key] as { label: string; short: string; hint: string };
  return `${label} ${short} ${hint}`.toLowerCase();
};

/** `"all"` when the group itself matches, the matching settings when only some do, null when nothing does. */
export function matchGroup(group: PanelGroup, tab: string, query: string): "all" | ReadonlySet<SettingKey> | null {
  const words = wordsOf(query);
  if (words.length === 0) return "all";
  if (hasAll(`${tab} ${group.title} ${group.words ?? ""}`.toLowerCase(), words)) return "all";
  const found = group.keys.filter((key) => hasAll(keyText(key), words));
  return found.length > 0 ? new Set(found) : null;
}
