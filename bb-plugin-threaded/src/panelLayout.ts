// Where each setting sits in the panel, and what the find box matches. Pure.
import { SETTINGS, TEXT_TARGETS, type BooleanKey } from "./shared.ts";

export type SettingKey = keyof typeof SETTINGS;

export type PanelGroup = {
  id: string;
  title: string;
  keys: readonly SettingKey[];
  /** What the find box should also match, for a group whose controls are not settings. */
  words?: string;
  /** What this thing is, under its box. */
  about?: string;
  /** Which part its controls that are not settings belong to. */
  extras?: Part;
};

/** Every page shows its settings in two boxes, so a setting that changes what Threaded does is never hunted for among
 * the ones that change how it looks. */
export type Part = "behavior" | "layout";
export const PARTS: readonly Part[] = ["behavior", "layout"];
export const PART_TITLES: Record<Part, string> = { behavior: "Behavior", layout: "Layout" };

/**
 * What Threaded does: a feature switched on or off (the search box, notifications, ports, the hover card, its composer),
 * every on/off switch for a feature, even one that only changes looks (animations, guide lines, Activity Fade, caps),
 * what it lists, when things open, and what it does by itself. Everything else is how it looks: where, how big, which
 * colours, and which details a thing shows.
 */
const BEHAVIOR_KEYS: ReadonlySet<SettingKey> = new Set<SettingKey>([
  "showMenu", "needsYou", "superPinsOn", "activeSort", "rowButtons", "finishedUnread", "finishedAway", "stickWorking",
  "peekChildren", "peekProjects", "peekStatusesOff", "peekProjectStatusesOff", "pinnedChildren", "expandOnChild", "hoverCard", "hoverProjects", "hoverChildCards",
  "hoverAbovePins", "hoverDelay", "hoverMessageTip", "cleanOnSettle", "autoSettleMerged", "autoSettleQuiet",
  "autoSettleDays", "autoCollapse", "autoCollapseHours", "searchBox", "noticesBox", "showPorts", "hoverComposer",
  "hoverListProject", "hoverListThread", "phaseLines", "foldMotion",
  "activityFade", "guideLines", "capSections", "capChildren",
  "dragNest", "dragChildren", "dragUnnest", "dragOrder", "dragSections", "dragSuper", "dragProjects",
]);
export const partOf = (key: SettingKey): Part => (BEHAVIOR_KEYS.has(key) ? "behavior" : "layout");

/** The parts a group has something in, Behavior first. */
export const partsOf = (group: PanelGroup): readonly Part[] => PARTS.filter((part) => group.extras === part || group.keys.some((key) => partOf(key) === part));

const textOf = (target: keyof typeof TEXT_TARGETS) => Object.values(TEXT_TARGETS[target]) as SettingKey[];

/** The rail's pages, one per thing in the sidebar; each page's groups are its tabs. */
export const PANEL = [
  {
    tab: "Sidebar",
    groups: [
      { id: "general", title: "General", keys: ["groupDivider", "showMenu"] },
      { id: "drag", title: "Drag and Drop", keys: ["dragNest", "dragChildren", "dragUnnest", "dragOrder", "dragSections", "dragSuper", "dragProjects"], words: "drag drop move nest reorder", about: "What dragging a thread or a project can do. A drop that needs a switched-off move is refused, and no ghost shows for it. Alt and an arrow key follow the same switches." },
    ],
  },
  {
    tab: "Animations",
    groups: [
      { id: "motion", title: "Motion", keys: ["spinner", "foldMotion"], words: "working spinner circle fold slide", extras: "layout", about: "How Threaded moves: the spinner on a working thread, and folds that slide. Your system's reduced motion setting turns all of it off." },
      { id: "phasing", title: "Phasing", extras: "layout", keys: ["phaseLines", "phaseVariant", "phaseStyle", "phaseSpeed", "phaseStrength", "phaseFade", "phaseGlow", "phaseGlowSize"], words: "working lines pulse heartbeat blink wave glow speed strength fade out stop" },
    ],
  },
  { tab: "Search", groups: [{ id: "search", title: "Search", keys: ["searchBox", "searchPlace"], words: "Filter find", about: "Narrows the list as you type, by thread title, branch or project. Matching threads keep their parents, and folded groups open while you search. Escape clears it." }] },
  { tab: "Notifications", groups: [{ id: "notifications", title: "Notifications", keys: ["noticesBox", "noticesTwoRows", "noticesRows", "noticesColor", "noticesTipWidth"], words: "bell alerts history unseen background two line tooltip width", about: "Keeps a history of BB notifications behind a bell beside the search box. Recording starts when this is on, so earlier notifications are not listed." }] },
  { tab: "Needs You", groups: [{ id: "needs", title: "Needs You", keys: ["needsYou", "needsTitle"], about: "Collects every thread waiting on your answer, or failed and unread, at the top of the sidebar, so nothing sits blocked inside a folded project. Each thread also stays in its project, and a click opens it." }] },
  { tab: "Super Pins", groups: [{ id: "super", title: "Super Pins", keys: ["superPinsOn", "superTitle", "superStubs"], words: "star", about: "Keeps your most important threads at the top of the sidebar, across every project. Super-pin a thread from its menu or hover card, or drag it onto the Super Pins header. Its children come with it, and settling it ends the Super Pin." }] },
  {
    tab: "Projects",
    groups: [
      { id: "title", title: "Title", keys: ["projectIcons", "showCounts", "projectRuleAlpha", "projectRuleLive", "projectRuleLiveAlpha", ...textOf("project")], words: "project font colour color weight case" },
      { id: "sections", title: "Sections", extras: "layout", keys: ["activeSort", "sectionNames", "capSections", "capUnit", "capView", "capPixels"], words: "per project order pinned active settled folded off long grouped ungrouped default" },
      { id: "sectionText", title: "Section Text", keys: textOf("section"), words: "section font colour color weight case" },
      { id: "projects", title: "Your Projects", extras: "behavior", keys: [], words: "colour color rename remove show manage custom sections" },
    ],
  },
  {
    tab: "Threads",
    groups: [
      { id: "rows", title: "Rows", keys: ["density", "rowHeight", "indent", "rowButtons", "finishedUnread", "finishedAway", "showPorts", "stickWorking"] },
      { id: "highlights", title: "Highlights", keys: ["rowActiveColor", "rowActiveAlpha", "rowHoverColor", "rowHoverAlpha"], words: "selected current alpha opacity background" },
      { id: "children", title: "Children", keys: ["guideLines", "peekChildren", "peekStatusesOff", "peekProjects", "peekProjectStatusesOff", "pinnedChildren", "expandOnChild", "countNested", "capChildren", "capChildUnit", "capChildView", "capChildPixels"], words: "long lines" },
      { id: "text", title: "Text", keys: textOf("thread"), words: "thread title font colour color weight case" },
      { id: "fade", title: "Activity Fade", keys: ["activityFade", "fadeColor", "fadeHours"], words: "quiet age dim" },
    ],
  },
  {
    tab: "Hover Card",
    groups: [
      { id: "opening", title: "Opening", keys: ["hoverCard", "hoverProjects", "hoverChildCards", "hoverAbovePins", "hoverDelay", "hoverWidth"] },
      { id: "actions", title: "Actions", keys: ["hoverActions", "hoverActionLabels", "hoverActionsInBar", "hoverActionOrder", "hoverActionsOff"], words: "buttons float pin super settle rename split more arrange order", about: "What the card's actions row holds, in order. It wraps onto another line when it runs out of room." },
      { id: "content", title: "Rows", keys: ["hoverSectionOrder", "hoverTimes", "hoverLocation", "hoverChanges", "hoverFamily", "hoverListProject", "hoverListThread", "hoverListView", "hoverPorts"], words: "children threads list pill content arrange order sections", about: "The card's rows, top to bottom." },
      { id: "timeline", title: "Timeline", keys: ["hoverReply", "hoverMessages", "hoverMessagesUnit", "hoverMessagesView", "hoverMessagesHeight", "hoverMessageLines", "hoverMessageTip"] },
      { id: "kept", title: "Composer", keys: ["hoverComposer", "hoverComposerRows"], words: "kept cards height rows" },
    ],
  },
  { tab: "Automation", groups: [{ id: "settling", title: "Settling", keys: ["cleanOnSettle", "autoSettleMerged", "autoSettleQuiet", "autoSettleDays"] }, { id: "collapsing", title: "Collapsing", keys: ["autoCollapse", "autoCollapseHours"], words: "fold auto" }] },
  { tab: "Data", groups: [{ id: "data", title: "Data", extras: "behavior", keys: [], words: "import bb sidebar settled order reset defaults everything" }] },
] as const satisfies readonly { tab: string; groups: readonly PanelGroup[] }[];

export type PanelTab = (typeof PANEL)[number]["tab"];
export type GroupId = (typeof PANEL)[number]["groups"][number]["id"];

/** Evenly spread labels under a slider, each placed at its real value. */
export function sliderTicks(min: number, max: number, count = 5) {
  const ticks: { value: number; at: number }[] = [];
  for (let index = 0; index < count; index += 1) {
    const value = Math.round(min + ((max - min) * index) / (count - 1));
    if (ticks.at(-1)?.value !== value) ticks.push({ value, at: max === min ? 0 : (value - min) / (max - min) });
  }
  return ticks;
}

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

const SHOWN: readonly [string, string] = ["Shown", "Hidden"];
/** For a feature that is either working or not; a word like Steady would read as another way of it being on. */
const ON: readonly [string, string] = ["On", "Off"];

/** What each switch's two states are called, on then off. Title Case, so the build reads none of them as a utility. */
export const STATE_WORDS: Record<BooleanKey, readonly [string, string]> = {
  foldMotion: ON,
  capSections: ON,
  capChildren: ON,
  stickWorking: ON,
  activityFade: ON,
  projectSlant: ["Italic", "Upright"],
  sectionSlant: ["Italic", "Upright"],
  threadSlant: ["Italic", "Upright"],
  projectIcons: ["Icon Shown", "Icon Hidden"],
  rowButtons: ["Buttons", "Status"],
  finishedUnread: SHOWN,
  finishedAway: ON,
  showPorts: SHOWN,
  cleanOnSettle: ON,
  guideLines: SHOWN,
  phaseLines: ON,
  phaseGlow: ON,
  sectionNames: ["Names", "Icons Only"],
  pinnedChildren: ON,
  expandOnChild: ON,
  peekChildren: ON,
  peekProjects: ON,
  countNested: ["All Nested", "Direct Only"],
  showCounts: SHOWN,
  projectRuleLive: ON,
  needsYou: SHOWN,
  groupDivider: SHOWN,
  needsTitle: ["Title", "Icon Only"],
  superPinsOn: SHOWN,
  dragNest: ON,
  dragChildren: ON,
  dragUnnest: ON,
  dragOrder: ON,
  dragSections: ON,
  dragSuper: ON,
  dragProjects: ON,
  superTitle: ["Title", "Icon Only"],
  superStubs: ["Greyed Row", "No Row"],
  searchBox: SHOWN,
  noticesBox: SHOWN,
  noticesTwoRows: ON,
  hoverCard: ON,
  hoverProjects: ON,
  hoverChildCards: ON,
  hoverAbovePins: ["Above", "Behind"],
  hoverComposer: SHOWN,
  hoverActions: SHOWN,
  hoverActionLabels: ["Text", "Icons"],
  hoverActionsInBar: ["Drag Bar", "Own Row"],
  hoverLocation: SHOWN,
  hoverChanges: SHOWN,
  hoverReply: SHOWN,
  hoverMessageTip: ON,
  hoverFamily: SHOWN,
  hoverListProject: ["Open", "Closed"],
  hoverListThread: ["Open", "Closed"],
  hoverPorts: SHOWN,
  hoverTimes: SHOWN,
  autoSettleMerged: ON,
  autoSettleQuiet: ON,
  autoCollapse: ON,
  showMenu: SHOWN,
};

/**
 * Layout settings that only do something while a Behavior switch is on. With a switch off, the Layout box names it
 * above its greyed settings (`NeedsNote` in `Panel.tsx`).
 */
const HOVER_CARD = ["hoverCard"] as const;
export const NEEDS: Partial<Record<SettingKey, readonly SettingKey[]>> = {
  noticesTwoRows: ["noticesBox"],
  noticesColor: ["noticesBox"],
  noticesRows: ["noticesBox"],
  noticesTipWidth: ["noticesBox"],
  hoverActions: HOVER_CARD,
  hoverActionLabels: HOVER_CARD,
  hoverActionsInBar: HOVER_CARD,
  hoverActionOrder: HOVER_CARD,
  hoverActionsOff: HOVER_CARD,
  hoverWidth: HOVER_CARD,
  hoverSectionOrder: HOVER_CARD,
  hoverChanges: HOVER_CARD,
  hoverFamily: HOVER_CARD,
  hoverListView: HOVER_CARD,
  hoverReply: HOVER_CARD,
  hoverMessages: HOVER_CARD,
  hoverMessagesUnit: HOVER_CARD,
  hoverMessagesView: HOVER_CARD,
  hoverMessagesHeight: HOVER_CARD,
  hoverMessageLines: HOVER_CARD,
  hoverComposerRows: ["hoverCard", "hoverComposer"],
  phaseVariant: ["phaseLines"],
  phaseStyle: ["phaseLines"],
  phaseSpeed: ["phaseLines"],
  phaseStrength: ["phaseLines"],
  phaseFade: ["phaseLines"],
  phaseGlow: ["phaseLines"],
  phaseGlowSize: ["phaseLines"],
  fadeColor: ["activityFade"],
  fadeHours: ["activityFade"],
  capUnit: ["capSections"],
  capView: ["capSections"],
  capPixels: ["capSections"],
  capChildUnit: ["capChildren"],
  capChildView: ["capChildren"],
  capChildPixels: ["capChildren"],
  superTitle: ["superPinsOn"],
  superStubs: ["superPinsOn"],
  needsTitle: ["needsYou"],
};
