// What the page and the backend both read. No imports here: the page bundle must not pull in the backend's code.

type Common = { label: string; description?: string; short?: string; hint?: string };
type NumDef = Common & { type: "number"; default: number; min: number; max: number; unit?: string };
type BoolDef = Common & { type: "boolean"; default: boolean };
type TextDef = Common & { type: "string"; default: string };
type ChoiceDef = Common & { type: "select"; default: string; options: string[]; experimental_optionLabels: Record<string, string> };

/**
 * Every setting, once. The backend defines them from this list; keys, defaults, ranges and RPC inputs are
 * read off it. A setting is added here when the feature that reads it is built, never ahead of it.
 */
export const SETTINGS = {
  rowHeight: { type: "number", label: "Row height (px)", short: "Row height", hint: "24 to 48 pixels", unit: "px", default: 26, min: 24, max: 48 },
  indent: { type: "number", label: "Nesting indent (px)", short: "Nesting indent", hint: "12 to 24 pixels per level", unit: "px", default: 14, min: 12, max: 24 },
  activeSort: {
    type: "select",
    label: "Active order",
    short: "Active order",
    hint: "Manual is yours to drag; new threads arrive on top",
    default: "manual",
    options: ["manual", "recent", "waiting", "created"],
    experimental_optionLabels: { manual: "Manual", recent: "Recent", waiting: "Waiting", created: "Created" },
  },
  density: {
    type: "select",
    label: "Row density",
    short: "Row density",
    hint: "Full adds the branch and age under each title",
    default: "compact",
    options: ["compact", "full"],
    experimental_optionLabels: { compact: "Compact", full: "Full" },
  },
  foldMotion: { type: "boolean", label: "Fold animation", short: "Fold animation", hint: "Threads and sections slide open and shut", default: true },
  capSections: { type: "boolean", label: "Cap section height", short: "Cap section height", hint: "A long section scrolls inside its own box", default: true },
  capUnit: {
    type: "select",
    label: "Cap measured in",
    short: "Measured in",
    hint: "A share of the window, or a set number of pixels",
    default: "view",
    options: ["view", "pixels"],
    experimental_optionLabels: { view: "View height", pixels: "Pixels" },
  },
  capView: { type: "number", label: "Section cap (% of window)", short: "Section cap", hint: "10 to 90 percent of the window", unit: "vh", default: 30, min: 10, max: 90 },
  capPixels: { type: "number", label: "Section cap (px)", short: "Section cap", hint: "120 to 1200 pixels", unit: "px", default: 320, min: 120, max: 1200 },
  capChildren: { type: "boolean", label: "Cap child threads", short: "Cap child threads", hint: "A parent's long list of children scrolls inside its own box", default: true },
  capChildUnit: {
    type: "select",
    label: "Child cap measured in",
    short: "Measured in",
    hint: "A share of the window, or a set number of pixels",
    default: "view",
    options: ["view", "pixels"],
    experimental_optionLabels: { view: "View height", pixels: "Pixels" },
  },
  capChildView: { type: "number", label: "Child cap (% of window)", short: "Child cap", hint: "10 to 90 percent of the window", unit: "vh", default: 20, min: 10, max: 90 },
  capChildPixels: { type: "number", label: "Child cap (px)", short: "Child cap", hint: "120 to 1200 pixels", unit: "px", default: 240, min: 120, max: 1200 },
  stickWorking: { type: "boolean", label: "Keep working threads in view", short: "Keep working threads in view", hint: "In a scrolling box, a working thread stays at the top once you scroll past it", default: true },
  activityFade: { type: "boolean", label: "Activity Fade", short: "Activity Fade", hint: "Thread and project titles drift to one colour the longer they sit quiet", default: false },
  fadeColor: { type: "string", label: "Activity Fade colour", short: "Faded colour", hint: "Where quiet titles end up; dims with the theme until you pick one", default: "" },
  fadeHours: { type: "number", label: "Activity Fade duration (hours)", short: "Fully faded after", hint: "1 to 24 hours, then 2 to 30 days, without activity", unit: "h", default: 72, min: 1, max: 720 },
  projectColor: { type: "string", label: "Project text colour", short: "Colour", hint: "Follows the theme until you pick one", default: "" },
  projectFont: { type: "select", label: "Project font", short: "Font", hint: "Default follows bb", default: "default", options: ["default", "sans", "serif", "mono", "soft", "custom"], experimental_optionLabels: { default: "Default", sans: "Sans", serif: "Serif", mono: "Mono", soft: "Rounded", custom: "Custom" } },
  projectFontName: { type: "string", label: "Project custom font", short: "Font name", hint: "Any font installed on this device", default: "" },
  projectSize: { type: "number", label: "Project text size (px)", short: "Size", hint: "9 to 20 pixels", unit: "px", default: 13, min: 9, max: 20 },
  projectWeight: { type: "select", label: "Project font weight", short: "Weight", hint: "Default keeps this row's usual weight", default: "default", options: ["default", "300", "400", "500", "600", "700"], experimental_optionLabels: { default: "Default", "300": "Light", "400": "Regular", "500": "Medium", "600": "Semibold", "700": "Bold" } },
  projectCase: { type: "select", label: "Project letter case", short: "Letter case", hint: "Changes how it shows, not the name", default: "asis", options: ["asis", "words", "caps", "lower"], experimental_optionLabels: { asis: "As written", words: "Capitalize", caps: "Upper", lower: "Lower" } },
  projectSlant: { type: "boolean", label: "Project Italic", short: "Italic", hint: "Slanted letters", default: false },
  sectionColor: { type: "string", label: "Section text colour", short: "Colour", hint: "Follows the theme until you pick one", default: "" },
  sectionFont: { type: "select", label: "Section font", short: "Font", hint: "Default follows bb", default: "default", options: ["default", "sans", "serif", "mono", "soft", "custom"], experimental_optionLabels: { default: "Default", sans: "Sans", serif: "Serif", mono: "Mono", soft: "Rounded", custom: "Custom" } },
  sectionFontName: { type: "string", label: "Section custom font", short: "Font name", hint: "Any font installed on this device", default: "" },
  sectionSize: { type: "number", label: "Section text size (px)", short: "Size", hint: "9 to 20 pixels", unit: "px", default: 11, min: 9, max: 20 },
  sectionWeight: { type: "select", label: "Section font weight", short: "Weight", hint: "Default keeps this row's usual weight", default: "default", options: ["default", "300", "400", "500", "600", "700"], experimental_optionLabels: { default: "Default", "300": "Light", "400": "Regular", "500": "Medium", "600": "Semibold", "700": "Bold" } },
  sectionCase: { type: "select", label: "Section letter case", short: "Letter case", hint: "Changes how it shows, not the name", default: "asis", options: ["asis", "words", "caps", "lower"], experimental_optionLabels: { asis: "As written", words: "Capitalize", caps: "Upper", lower: "Lower" } },
  sectionSlant: { type: "boolean", label: "Section Italic", short: "Italic", hint: "Slanted letters", default: false },
  threadColor: { type: "string", label: "Thread text colour", short: "Colour", hint: "Follows the theme until you pick one", default: "" },
  threadFont: { type: "select", label: "Thread font", short: "Font", hint: "Default follows bb", default: "default", options: ["default", "sans", "serif", "mono", "soft", "custom"], experimental_optionLabels: { default: "Default", sans: "Sans", serif: "Serif", mono: "Mono", soft: "Rounded", custom: "Custom" } },
  threadFontName: { type: "string", label: "Thread custom font", short: "Font name", hint: "Any font installed on this device", default: "" },
  threadSize: { type: "number", label: "Thread text size (px)", short: "Size", hint: "9 to 20 pixels", unit: "px", default: 13, min: 9, max: 20 },
  threadWeight: { type: "select", label: "Thread font weight", short: "Weight", hint: "Default keeps this row's usual weight", default: "default", options: ["default", "300", "400", "500", "600", "700"], experimental_optionLabels: { default: "Default", "300": "Light", "400": "Regular", "500": "Medium", "600": "Semibold", "700": "Bold" } },
  threadCase: { type: "select", label: "Thread letter case", short: "Letter case", hint: "Changes how it shows, not the name", default: "asis", options: ["asis", "words", "caps", "lower"], experimental_optionLabels: { asis: "As written", words: "Capitalize", caps: "Upper", lower: "Lower" } },
  threadSlant: { type: "boolean", label: "Thread Italic", short: "Italic", hint: "Slanted letters", default: false },
  projectIcons: { type: "boolean", label: "Project icons", short: "Project icons", hint: "The icon from each project's files, or its first letter", default: true },
  rowButtons: { type: "boolean", label: "Pin and Settle on row hover", short: "Pin and Settle on hover", hint: "Off, a row keeps its status on hover and the hover card has these actions", default: true },
  showPorts: { type: "boolean", label: "Open ports", short: "Open ports", hint: "Dev servers each thread has listening, read when a thread starts or stops", default: true },
  cleanOnSettle: { type: "boolean", label: "Clean on settle", short: "Clean on settle", hint: "Settling by hand closes the thread's terminals and stops the ports it started", default: true },
  guideLines: { type: "boolean", label: "Guide lines", short: "Guide lines", hint: "Lines from a thread to its children; a working thread's line takes its project colour", default: true },
  phaseLines: { type: "boolean", label: "Phase working lines", short: "Phase working lines", hint: "The working path fades between its project colour and a dimmer blend", default: true },
  sectionNames: { type: "boolean", label: "Section names", short: "Section names", hint: "Off shows only the icon, with the name when you point at it", default: true },
  showCounts: { type: "boolean", label: "Thread counts on projects", short: "Project counts", hint: "How many threads each project holds; sections always show theirs", default: false },
  needsYou: { type: "boolean", label: "Needs You section", short: "Needs You", hint: "Threads waiting on your answer, or failed and unread, above Super Pins", default: true },
  superStubs: { type: "boolean", label: "Keep a greyed row in the project", short: "Greyed row in its project", hint: "A super-pinned thread keeps its place, greyed; a click goes to the Super Pins row", default: true },
  searchBox: { type: "boolean", label: "Search box", short: "Search box", hint: "Narrow the list by title, branch or project", default: true },
  searchPlace: { type: "select", label: "Search box position", short: "Position", hint: "Which end of the sidebar it sits at", default: "bottom", options: ["bottom", "top"], experimental_optionLabels: { bottom: "Bottom", top: "Top" } },
  hoverCard: { type: "boolean", label: "Hover card", short: "Hover card", hint: "A thread's details and actions when you rest on its row", default: true },
  hoverProjects: { type: "boolean", label: "Hover card on project titles", short: "On project titles", hint: "Actions, activity and the project's own colour and sections", default: true },
  hoverAbovePins: { type: "boolean", label: "Hover cards above kept cards", short: "Above Kept Cards", hint: "A card from the sidebar opens over cards kept on top", default: true },
  hoverComposer: { type: "boolean", label: "Hover card composer", short: "Composer", hint: "A small box that sends a message to the thread", default: true },
  hoverDelay: { type: "number", label: "Hover card delay (ms)", short: "Delay", hint: "How long to rest on a row before it opens", unit: "ms", default: 150, min: 0, max: 800 },
  hoverWidth: { type: "number", label: "Hover card width (px)", short: "Width", hint: "320 to 640 pixels", unit: "px", default: 460, min: 320, max: 640 },
  hoverActions: { type: "boolean", label: "Hover card actions", short: "Actions", hint: "Pin, Super Pin, Settle, Split, Copy and the full menu", default: true },
  hoverLocation: { type: "boolean", label: "Hover card location", short: "Location", hint: "Project, branch, folder and host", default: true },
  hoverAgent: { type: "boolean", label: "Hover card agent", short: "Agent", hint: "Agent, model, effort and mode", default: true },
  hoverChanges: { type: "boolean", label: "Hover card changes and PRs", short: "Changes and PRs", hint: "Uncommitted changes, and pull requests you can expand", default: true },
  hoverReply: { type: "boolean", label: "Hover card last messages", short: "Last messages", hint: "The latest messages, two lines each", default: true },
  hoverMessages: { type: "number", label: "Hover card messages", short: "Messages shown", hint: "1 to 20 of the latest messages", unit: "", default: 3, min: 1, max: 20 },
  hoverMessageLines: { type: "number", label: "Hover card message lines", short: "Lines per message", hint: "How much of each message the timeline shows, 1 to 12 lines", unit: "", default: 2, min: 1, max: 12 },
  hoverMessageTip: { type: "boolean", label: "Hover card full messages", short: "Full message on hover", hint: "Resting on a message shows all of it, formatted, beside the card", default: true },
  hoverMessagesHeight: { type: "number", label: "Hover card messages height (px)", short: "Messages max height", hint: "Taller lists scroll inside the card, 80 to 640 pixels", unit: "px", default: 240, min: 80, max: 640 },
  hoverFamily: { type: "boolean", label: "Hover card children", short: "Children", hint: "Jump to a child thread", default: true },
  hoverPorts: { type: "boolean", label: "Hover card ports", short: "Ports", hint: "Open or stop a thread's ports", default: true },
  hoverTimes: { type: "boolean", label: "Hover card activity", short: "Activity", hint: "Updated, created, turns, context and tokens", default: true },
  autoSettleMerged: { type: "boolean", label: "Settle when the pull request closes", short: "Settle on merged PR", hint: "A thread whose pull request merged or closed after its last work", default: false },
  autoSettleQuiet: { type: "boolean", label: "Settle quiet threads", short: "Settle quiet threads", hint: "Nothing new for a while, and no open pull request", default: false },
  autoSettleDays: { type: "number", label: "Quiet for (days)", short: "Quiet for", hint: "1 to 90 days", unit: "d", default: 14, min: 1, max: 90 },
  showMenu: { type: "boolean", label: "Show Threaded in thread menus", short: "Settings in thread menus", hint: "Off: open these settings from bb's settings page", default: true },
} satisfies Record<string, BoolDef | NumDef | ChoiceDef | TextDef>;

type All = typeof SETTINGS;
type KeysOf<T extends string> = { [K in keyof All]: All[K] extends { type: T } ? K : never }[keyof All];
export type NumberKey = KeysOf<"number">;

export type BooleanKey = KeysOf<"boolean">;
export const BOOLEAN_KEYS = (Object.keys(SETTINGS) as (keyof All)[]).filter((key) => SETTINGS[key].type === "boolean") as BooleanKey[];
export const readBoolean = (values: Record<string, unknown> | undefined, key: BooleanKey): boolean => {
  const value = values?.[key];
  return typeof value === "boolean" ? value : SETTINGS[key].default;
};

export type TextKey = KeysOf<"string">;
export const STRING_KEYS = (Object.keys(SETTINGS) as (keyof All)[]).filter((key) => SETTINGS[key].type === "string") as TextKey[];
const FONT_NAME = /^(?!.*url)[\w ,'"-]{0,80}$/i;
/** A colour key takes a hex colour or nothing, a font name only the characters of a name. */
export const isTextValue = (key: TextKey, value: unknown): value is string => {
  if (typeof value !== "string") return false;
  return key.endsWith("Color") ? value === "" || /^#[0-9a-f]{6}$/.test(value) : FONT_NAME.test(value);
};
export const readText = (values: Record<string, unknown> | undefined, key: TextKey): string => {
  const value = values?.[key];
  return isTextValue(key, value) ? value : SETTINGS[key].default;
};

/** The settings of each kind of text, by what they do. */
const textKeys = <T extends "project" | "section" | "thread">(target: T) =>
  ({ color: `${target}Color`, font: `${target}Font`, fontName: `${target}FontName`, size: `${target}Size`, weight: `${target}Weight`, letters: `${target}Case`, slant: `${target}Slant` }) as const;
export const TEXT_TARGETS = { project: textKeys("project"), section: textKeys("section"), thread: textKeys("thread") };
export type TextTarget = keyof typeof TEXT_TARGETS;
export const TEXT_KEYS = Object.keys(TEXT_TARGETS) as TextTarget[];

export type ChoiceKey = KeysOf<"select">;
export const CHOICE_KEYS = (Object.keys(SETTINGS) as (keyof All)[]).filter((key) => SETTINGS[key].type === "select") as ChoiceKey[];
export const readChoice = (values: Record<string, unknown> | undefined, key: ChoiceKey): string => {
  const value = values?.[key];
  return typeof value === "string" && SETTINGS[key].options.includes(value) ? value : SETTINGS[key].default;
};
export type ActiveSort = "manual" | "recent" | "waiting" | "created";

export const NUMBER_KEYS = (Object.keys(SETTINGS) as (keyof All)[]).filter((key) => SETTINGS[key].type === "number") as NumberKey[];

/** A number held to its setting's range and rounded, or its default when it is not a number. */
export function readNumber(values: Record<string, unknown> | undefined, key: NumberKey): number {
  const { min, max, default: fallback } = SETTINGS[key];
  const value = values?.[key];
  return Math.round(Math.min(max, Math.max(min, typeof value === "number" && Number.isFinite(value) ? value : fallback)));
}

/** The one realtime channel: what changed in the saved state, so other windows apply it without a refetch. */
export const CHANNEL = "threaded-state";
export type Change =
  | { kind: "fold"; key: string; on: boolean }
  | { kind: "super"; ids: string[] }
  /** `at` is null when a thread is taken out of Settled. Settling also ends its Super Pin. */
  | { kind: "settle"; id: string; at: number | null }
  /** `value` is null when a project goes back to the default sections. */
  | { kind: "sections"; projectId: string; value: SectionConfig | null }
  | { kind: "order"; projectId: string; ids: string[] }
  | { kind: "projectOrder"; ids: string[] }
  /** Projects left out of the list. */
  | { kind: "omitted"; ids: string[] }
  /** `color` is null when a project goes back to no colour. */
  | { kind: "color"; projectId: string; color: string | null }
  /** What an auto-settle pass left. */
  | { kind: "policy"; settled: Record<string, number>; auto: string[] }
  /** The hover cards kept on screen. */
  | { kind: "pins"; pins: PinnedSpot[] };

/** A thread a provider limit stopped, pushed by the backend on its own channel. */
export const LIMITS_CHANNEL = "threaded-limits";
/** What the hover card reads from a thread's events when it opens. */
export type ThreadDetails = {
  model: string | null;
  effort: string | null;
  mode: string | null;
  turns: number;
  /** There are more turns than were counted. */
  turnsCapped: boolean;
  contextUsed: number | null;
  contextWindow: number | null;
  tokens: number | null;
};

/**
 * `relay` came from another thread (`fromThread`), `notice` from bb or an automation, `failed` is an error or a stopped turn.
 * `label` names a notice or failure, `answer` is what the reader picked on an answered question, `attached` counts files sent along.
 */
export type ThreadMessage = {
  role: "user" | "agent" | "question" | "answered" | "relay" | "notice" | "failed";
  text: string;
  answer?: string;
  label?: string;
  fromThread?: string;
  attached?: string;
  at: number | null;
  seq: number | null;
};

/** The longest message the card's composer sends. */
export const MAX_SEND_LENGTH = 20_000;

/** How many of a thread's latest messages the card shows. */

export type WorkPullRequest = {
  environmentId: string;
  number: number;
  title: string;
  state: "draft" | "open" | "merged" | "closed";
  url: string;
  checks: string;
  checksPassed: number;
  checksFailed: number;
  checksTotal: number;
  review: string;
  files: number;
  insertions: number;
  deletions: number;
};

export type ThreadWork = {
  /** The thread's own uncommitted changes. */
  changes: { files: number; insertions: number; deletions: number } | null;
  prs: WorkPullRequest[];
};

/** How many environments of a thread's family the card asks about. */
export const MAX_WORK_ENVIRONMENTS = 12;

export type ThreadLimit = {
  message: string;
  resetsAt: number | null;
  /** Threaded's scheduled Continue, when there is one. */
  continueAt: number | null;
  continueId: string | null;
  failed: boolean;
  /** bb has its own retry of the failed turn queued. */
  retrying: boolean;
};
export type LimitChange = { id: string; limit: ThreadLimit | null };

/** A listening port as the page sees it. */
export const PORTS_CHANNEL = "threaded-ports";
export type RowPort = { port: number; pid: number | null; name: string; startedAt: string | null };
export type PortChange = { id: string; ports: RowPort[] };

/** What a settle closed, for the notice. */
export const CLEAN_CHANNEL = "threaded-clean";
export type CleanNotice = { id: string; note: string };

export const SECTIONS = ["pinned", "working", "active", "settled"] as const;
export type Section = (typeof SECTIONS)[number];

/** One project's sections: their order, which are off, and which start folded. */
export type SectionConfig = { order: Section[]; off: Section[]; folded: Section[] };
export const DEFAULT_SECTIONS: SectionConfig = { order: [...SECTIONS], off: [], folded: ["settled"] };
/** The key in `projects.sections` that every project without its own config follows. */
export const ALL_PROJECTS = "__all";

/** Everything Threaded saves, synced across devices. */
/** A hover card kept on screen: a thread's id or `project:<id>`, and where it stands. */
export type PinnedSpot = { key: string; x: number; y: number };
export const MAX_PINS = 12;
const PIN_KEY = /^(project:)?[\w-]{1,80}$/;
const PIN_RANGE = 100_000;
export const isPinnedSpot = (value: unknown): value is PinnedSpot => {
  if (typeof value !== "object" || value === null) return false;
  const { key, x, y } = value as Record<string, unknown>;
  return typeof key === "string" && PIN_KEY.test(key) && Number.isInteger(x) && Number.isInteger(y) && Math.abs(x as number) <= PIN_RANGE && Math.abs(y as number) <= PIN_RANGE;
};

export type SavedState = {
  /** The hover cards kept on screen. */
  pins: PinnedSpot[];
  /** Keys of the groups that differ from their default fold: `p:<project>`, `s:<project>:<section>`, `t:<thread>`. */
  folds: string[];
  /** Super-pinned thread ids, in order. */
  superPins: string[];
  /** Thread id to when it was settled. */
  settled: Record<string, number>;
  /** The settled threads a rule settled, not the reader. */
  auto: string[];
  /** Manual thread order per project. */
  order: Record<string, string[]>;
  /** Project order, projects left out of the list, and each project's own sections. */
  projects: { order: string[]; omitted: string[]; sections: Record<string, SectionConfig>; colors: Record<string, string> };
};

export const EMPTY_STATE: SavedState = { pins: [], folds: [], superPins: [], settled: {}, auto: [], order: {}, projects: { order: [], omitted: [], sections: {}, colors: {} } };

/** The most groups that can differ from their default, and the longest key: saved values are bounded. */
/** The extra height of a row in Full density, for its second line. */
export const FULL_EXTRA = 16;

export const MAX_FOLDS = 5000;
export const MAX_SUPER_PINS = 200;
export const MAX_SETTLED = 5000;
const FOLD_KEY = /^(p:[\w-]{1,80}|s:[\w-]{1,80}:[a-z]{1,16}|t:[\w-]{1,80})$/;
export const isFoldKey = (value: unknown): value is string => typeof value === "string" && FOLD_KEY.test(value);
const COLOR = /^#[0-9a-f]{6}$/;
export const isColor = (value: unknown): value is string => typeof value === "string" && COLOR.test(value);
const ID = /^[\w-]{1,80}$/;
export const isId = (value: unknown): value is string => typeof value === "string" && ID.test(value);

/** The statuses bb gives a thread while it works. */
export const BUSY_STATUSES: ReadonlySet<string> = new Set(["starting", "active", "stopping"]);

/** The Activity Fade slider's stops, in hours: each hour up to a day, then each day. */
export const FADE_STOPS: readonly number[] = [...Array.from({ length: 24 }, (_, index) => index + 1), ...Array.from({ length: 29 }, (_, index) => (index + 2) * 24)];
/** The stop nearest a saved value. */
export const fadeStopIndex = (hours: number) => FADE_STOPS.reduce((best, stop, index) => (Math.abs(stop - hours) < Math.abs(FADE_STOPS[best]! - hours) ? index : best), 0);
export const fadeStopLabel = (hours: number) => (hours <= 24 ? `${hours}h` : `${Math.round(hours / 24)}d`);
