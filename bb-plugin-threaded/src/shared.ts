// What the page and the backend both read. No imports here: the page bundle must not pull in the backend's code.

type Common = { label: string; description?: string; short?: string; hint?: string };
type NumDef = Common & { type: "number"; default: number; min: number; max: number; unit?: string };
type BoolDef = Common & { type: "boolean"; default: boolean };
type TextDef = Common & { type: "string"; default: string };
type ChoiceDef = Common & { type: "select"; default: string; options: string[]; experimental_optionLabels: Record<string, string> };

/**
 * Every setting, once. The backend defines them from this list; keys, defaults, ranges and RPC inputs are
 * read off it. A setting is added here when the feature that reads it is built, never ahead of it. A new one also
 * needs a place in `PANEL` (`panelLayout.ts`) and a control in `GroupBody` (`Panel.tsx`); a switch also needs
 * `STATE_WORDS` and a note in `panelHelp.ts`. The compiler or `panelLayout.test.ts` fails until the first and third are done.
 */
export const SETTINGS = {
  rowHeight: { type: "number", label: "Row height (px)", short: "Row height", hint: "How tall each row in the list is", unit: "px", default: 28, min: 24, max: 48 },
  indent: { type: "number", label: "Nesting indent (px)", short: "Nesting indent", hint: "How far each level of children steps in", unit: "px", default: 18, min: 12, max: 24 },
  activeSort: {
    type: "select",
    label: "Active order",
    short: "Active order",
    hint: "Manual is yours to drag; new threads arrive on top",
    default: "recent",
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
  spinner: {
    type: "select",
    label: "Working spinner",
    short: "Spinner",
    hint: "Used everywhere a thread shows it is working",
    default: "arc",
    options: ["bb", "arc", "orbit", "breathe", "dots"],
    experimental_optionLabels: { bb: "BB", arc: "Arc", orbit: "Orbit", breathe: "Breathe", dots: "Dots" },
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
  capView: { type: "number", label: "Section cap (% of window)", short: "Max height", hint: "A section taller than this share of the window scrolls inside its own box", unit: "vh", default: 25, min: 10, max: 90 },
  capPixels: { type: "number", label: "Section cap (px)", short: "Max height", hint: "A section taller than this scrolls inside its own box", unit: "px", default: 320, min: 120, max: 1200 },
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
  capChildView: { type: "number", label: "Child cap (% of window)", short: "Max height", hint: "A parent's children taller than this share of the window scroll inside their own box", unit: "vh", default: 16, min: 10, max: 90 },
  capChildPixels: { type: "number", label: "Child cap (px)", short: "Max height", hint: "A parent's children taller than this scroll inside their own box", unit: "px", default: 240, min: 120, max: 1200 },
  stickWorking: { type: "boolean", label: "Keep working threads in view", short: "Keep working threads in view", hint: "In a scrolling box, a working thread stays at the top once you scroll past it", default: true },
  activityFade: { type: "boolean", label: "Activity Fade", short: "Activity Fade", hint: "Thread and project titles drift to one colour the longer they sit quiet", default: true },
  rowActiveColor: { type: "string", label: "Open thread colour", short: "Open thread colour", hint: "The highlight on the thread you have open; follows the theme until you pick one", default: "" },
  rowActiveAlpha: { type: "number", label: "Open thread strength (percent)", short: "Open thread strength", hint: "How strongly that colour shows, 0 to 100 percent", unit: "%", default: 10, min: 0, max: 100 },
  rowHoverColor: { type: "string", label: "Hover colour", short: "Hover colour", hint: "The highlight on a row under the pointer; follows the theme until you pick one", default: "" },
  projectRuleAlpha: { type: "number", label: "Project line strength (percent)", short: "Line strength", hint: "The line from a project's title to its pill, 0 to 100 percent", unit: "%", default: 8, min: 0, max: 100 },
  projectRuleLive: { type: "boolean", label: "Project line lights while working", short: "Line lights while working", hint: "In the project's colour, phasing like the guide lines", default: true },
  projectRuleLiveAlpha: { type: "number", label: "Working line strength (percent)", short: "Working line strength", hint: "The lit line while the project works, 0 to 100 percent", unit: "%", default: 33, min: 0, max: 100 },
  rowHoverAlpha: { type: "number", label: "Hover strength (percent)", short: "Hover strength", hint: "How strongly that colour shows, 0 to 100 percent", unit: "%", default: 4, min: 0, max: 100 },
  fadeColor: { type: "string", label: "Activity Fade colour", short: "Faded colour", hint: "Where quiet titles end up; dims with the theme until you pick one", default: "#9c9c9c" },
  fadeHours: { type: "number", label: "Activity Fade duration (hours)", short: "Fully faded after", hint: "How long a thread stays quiet before its title reaches the faded colour", unit: "h", default: 24, min: 1, max: 720 },
  projectColor: { type: "string", label: "Project text colour", short: "Colour", hint: "Follows the theme until you pick one", default: "#787878" },
  projectFont: { type: "select", label: "Project font", short: "Font", hint: "Default follows bb", default: "default", options: ["default", "sans", "serif", "mono", "soft", "custom"], experimental_optionLabels: { default: "Default", sans: "Sans", serif: "Serif", mono: "Mono", soft: "Rounded", custom: "Custom" } },
  projectFontName: { type: "string", label: "Project custom font", short: "Font name", hint: "Any font installed on this device", default: "" },
  projectSize: { type: "number", label: "Project text size (px)", short: "Size", hint: "9 to 20 pixels", unit: "px", default: 13, min: 9, max: 20 },
  projectWeight: { type: "select", label: "Project font weight", short: "Weight", hint: "Default keeps this row's usual weight", default: "default", options: ["default", "300", "400", "500", "600", "700"], experimental_optionLabels: { default: "Default", "300": "Light", "400": "Regular", "500": "Medium", "600": "Semibold", "700": "Bold" } },
  projectCase: { type: "select", label: "Project letter case", short: "Letter case", hint: "Changes how it shows, not the name", default: "asis", options: ["asis", "words", "caps", "minis", "lower"], experimental_optionLabels: { asis: "As written", words: "Capitalize", caps: "Upper", minis: "Small Caps", lower: "Lower" } },
  projectSlant: { type: "boolean", label: "Project Italic", short: "Italic", hint: "Slanted letters", default: false },
  sectionColor: { type: "string", label: "Section text colour", short: "Colour", hint: "Follows the theme until you pick one", default: "" },
  sectionFont: { type: "select", label: "Section font", short: "Font", hint: "Default follows bb", default: "default", options: ["default", "sans", "serif", "mono", "soft", "custom"], experimental_optionLabels: { default: "Default", sans: "Sans", serif: "Serif", mono: "Mono", soft: "Rounded", custom: "Custom" } },
  sectionFontName: { type: "string", label: "Section custom font", short: "Font name", hint: "Any font installed on this device", default: "" },
  sectionSize: { type: "number", label: "Section text size (px)", short: "Size", hint: "9 to 20 pixels", unit: "px", default: 11, min: 9, max: 20 },
  sectionWeight: { type: "select", label: "Section font weight", short: "Weight", hint: "Default keeps this row's usual weight", default: "default", options: ["default", "300", "400", "500", "600", "700"], experimental_optionLabels: { default: "Default", "300": "Light", "400": "Regular", "500": "Medium", "600": "Semibold", "700": "Bold" } },
  sectionCase: { type: "select", label: "Section letter case", short: "Letter case", hint: "Changes how it shows, not the name", default: "asis", options: ["asis", "words", "caps", "minis", "lower"], experimental_optionLabels: { asis: "As written", words: "Capitalize", caps: "Upper", minis: "Small Caps", lower: "Lower" } },
  sectionSlant: { type: "boolean", label: "Section Italic", short: "Italic", hint: "Slanted letters", default: false },
  threadColor: { type: "string", label: "Thread text colour", short: "Colour", hint: "Follows the theme until you pick one", default: "" },
  threadFont: { type: "select", label: "Thread font", short: "Font", hint: "Default follows bb", default: "default", options: ["default", "sans", "serif", "mono", "soft", "custom"], experimental_optionLabels: { default: "Default", sans: "Sans", serif: "Serif", mono: "Mono", soft: "Rounded", custom: "Custom" } },
  threadFontName: { type: "string", label: "Thread custom font", short: "Font name", hint: "Any font installed on this device", default: "" },
  threadSize: { type: "number", label: "Thread text size (px)", short: "Size", hint: "9 to 20 pixels", unit: "px", default: 13, min: 9, max: 20 },
  threadWeight: { type: "select", label: "Thread font weight", short: "Weight", hint: "Default keeps this row's usual weight", default: "default", options: ["default", "300", "400", "500", "600", "700"], experimental_optionLabels: { default: "Default", "300": "Light", "400": "Regular", "500": "Medium", "600": "Semibold", "700": "Bold" } },
  threadCase: { type: "select", label: "Thread letter case", short: "Letter case", hint: "Changes how it shows, not the name", default: "asis", options: ["asis", "words", "caps", "minis", "lower"], experimental_optionLabels: { asis: "As written", words: "Capitalize", caps: "Upper", minis: "Small Caps", lower: "Lower" } },
  threadSlant: { type: "boolean", label: "Thread Italic", short: "Italic", hint: "Slanted letters", default: false },
  projectIcons: { type: "boolean", label: "Project icons", short: "Project icons", hint: "The icon from each project's files, or its first letter", default: true },
  finishedUnread: { type: "boolean", label: "Finished turns", short: "Finished turns", hint: "A thread whose turn ended since you last opened it shows the unread dot and Finished", default: true },
  finishedAway: { type: "boolean", label: "Finished while away", short: "While the window is away", hint: "A turn that ends while BB's window is not focused counts too, even with the thread open, until you come back", default: true },
  rowButtons: { type: "boolean", label: "Pin and Settle on row hover", short: "Pin and Settle on hover", hint: "Off, a row keeps its status on hover and the hover card has these actions", default: true },
  showPorts: { type: "boolean", label: "Open ports", short: "Open ports", hint: "Dev servers each thread has listening, read when a thread starts or stops", default: true },
  cleanOnSettle: { type: "boolean", label: "Clean on settle", short: "Clean on settle", hint: "Settling by hand closes the thread's terminals and stops the ports it started", default: false },
  guideLines: { type: "boolean", label: "Guide lines", short: "Guide lines", hint: "Lines from a thread to its children; a working thread's line takes its project colour", default: true },
  phaseLines: { type: "boolean", label: "Phasing animation", short: "Phasing animation", hint: "Working lines, project icons and waiting icons fade between their colour and a dimmer blend", default: true },
  phaseSpeed: { type: "number", label: "Phasing speed (percent)", short: "Speed", hint: "How fast the colour comes and goes, 25 to 300 percent", unit: "%", default: 100, min: 25, max: 300 },
  phaseStrength: { type: "number", label: "Phasing strength (percent)", short: "Strength", hint: "How far the colour fades at its lowest, 0 to 100 percent", unit: "%", default: 50, min: 0, max: 100 },
  phaseStyle: {
    type: "select",
    label: "Phasing style",
    short: "Style",
    hint: "Stepped frames or a smooth fade",
    default: "smooth",
    options: ["stepped", "smooth"],
    experimental_optionLabels: { stepped: "Stepped", smooth: "Smooth" },
  },
  phaseVariant: {
    type: "select",
    label: "Phasing variant",
    short: "Variant",
    hint: "The shape of each cycle",
    default: "pulse",
    options: ["pulse", "beat", "blink", "wave"],
    experimental_optionLabels: { pulse: "Pulse", beat: "Heartbeat", blink: "Blink", wave: "Wave" },
  },
  phaseGlow: { type: "boolean", label: "Phasing glow", short: "Glow", hint: "Working lines and icons give off a soft light in their colour", default: false },
  phaseGlowSize: { type: "number", label: "Glow strength (percent)", short: "Glow strength", hint: "How far the light spreads, 0 to 100 percent", unit: "%", default: 25, min: 0, max: 100 },
  phaseFade: { type: "number", label: "Fade out (ms)", short: "Fade out", hint: "How long a path takes to settle back to grey when its thread stops, 0 to 3000 ms", unit: "ms", default: 1500, min: 0, max: 3000 },
  sectionNames: { type: "boolean", label: "Section names", short: "Section names", hint: "Off shows only the icon, with the name when you point at it", default: false },
  peekChildren: { type: "boolean", label: "Show busy children of folded threads", short: "Show busy children when folded", hint: "A folded thread still shows the children with a status you pick; its chevron stays folded", default: true },
  peekProjects: { type: "boolean", label: "Show busy threads of folded projects", short: "Also in folded projects", hint: "A folded project still lists its top-level threads with a status you pick, or the one you have open; its chevron stays folded", default: true },
  peekProjectStatusesOff: { type: "string", label: "Statuses that keep a folded project's thread out", short: "Which statuses, for projects", hint: "The statuses that do not keep a top-level thread showing under its folded project", default: "unread" },
  peekStatusesOff: { type: "string", label: "Statuses that keep a child out", short: "Which statuses", hint: "The statuses that do not keep a child showing", default: "unread" },
  pinnedChildren: { type: "boolean", label: "Always show pinned children when collapsed", short: "Pinned children when folded", hint: "A folded thread still shows its pinned children; its chevron stays folded", default: true },
  expandOnChild: { type: "boolean", label: "Open parent on new child", short: "Open on new child", hint: "A thread unfolds when a child is created in it", default: true },
  countNested: { type: "boolean", label: "Count all nested threads", short: "Count nested threads", hint: "Off counts only a thread's direct children", default: false },
  showCounts: { type: "boolean", label: "Thread counts on projects", short: "Project counts", hint: "How many threads each project holds; sections always show theirs", default: false },
  needsYou: { type: "boolean", label: "Needs You section", short: "Show section", hint: "Off removes the section; those threads still show their status in their projects", default: true },
  groupDivider: { type: "boolean", label: "Divider below Needs You and Super Pins", short: "Divider above projects", hint: "A line between those groups and the first project", default: true },
  needsTitle: { type: "boolean", label: "Needs You title", short: "Show title", hint: "Off leaves only the icon on its header", default: false },
  dragNest: { type: "boolean", label: "Drop on a thread nests it", short: "Nest under a thread", hint: "Dropping on the middle of a row makes the dragged thread its child", default: true },
  dragChildren: { type: "boolean", label: "Drop beside a child", short: "Place among children", hint: "Dropping on a child's edge puts the thread under the same parent, at that spot", default: true },
  dragUnnest: { type: "boolean", label: "Drag a child out of its parent", short: "Take out of a parent", hint: "Dropping a child on a section, a folder or between top-level rows makes it top-level", default: true },
  dragOrder: { type: "boolean", label: "Reorder within a section", short: "Reorder in a section", hint: "Dropping between rows of Pinned, Active or a folder saves that order; Alt and an arrow key too", default: true },
  dragSections: { type: "boolean", label: "Move between sections and folders", short: "Move between sections", hint: "Dropping in Pinned, Active, Settled or a folder pins, settles or files the thread", default: true },
  dragSuper: { type: "boolean", label: "Drag in and out of Super Pins", short: "Super Pins by dragging", hint: "Dropping in Super Pins adds or reorders a Super Pin; dragging one back to its project removes it", default: true },
  dragProjects: { type: "boolean", label: "Reorder projects", short: "Reorder projects", hint: "Dragging a project title moves the whole project", default: true },
  superPinsOn: { type: "boolean", label: "Super Pins", short: "Show section", hint: "Off removes the section and every Super Pin action; your pins come back when it is on again", default: true },
  superTitle: { type: "boolean", label: "Super Pins title", short: "Show title", hint: "Off leaves only the icon on its header", default: false },
  superStubs: { type: "boolean", label: "Keep a greyed row in the project", short: "Greyed row in project", hint: "A super-pinned thread keeps its place, greyed; a click goes to the Super Pins row", default: true },
  searchBox: { type: "boolean", label: "Search box", short: "Search box", hint: "Narrow the list by title, branch or project", default: true },
  noticesBox: { type: "boolean", label: "Notifications box", short: "Notifications", hint: "A bell beside the search box that opens every BB notification", default: true },
  noticesTwoRows: { type: "boolean", label: "Two-line notifications", short: "Two-line notifications", hint: "The thread's project and parents on top, its message below", default: true },
  noticesColor: { type: "string", label: "Notifications background", short: "Background", hint: "Behind the list and its open bell; matches the bell button until you pick one", default: "" },
  noticesRows: { type: "number", label: "Notification rows shown", short: "Rows shown", hint: "How many notifications the open box shows before it scrolls, 1 to 12", unit: "rows", default: 3, min: 1, max: 12 },
  noticesTipWidth: { type: "number", label: "Notification tooltip width (px)", short: "Tooltip width", hint: "How wide a notification opens when you rest on it", unit: "px", default: 420, min: 280, max: 720 },
  searchPlace: { type: "select", label: "Search box position", short: "Position", hint: "Which end of the sidebar the search box and bell sit at", default: "bottom", options: ["bottom", "top"], experimental_optionLabels: { bottom: "Bottom", top: "Top" } },
  hoverCard: { type: "boolean", label: "Hover card", short: "Hover card", hint: "A thread's details and actions when you rest on its row", default: true },
  hoverChildCards: { type: "boolean", label: "Hover cards from a card's list", short: "Child cards", hint: "Rest on a row in a card's list to open its card beside it", default: true },
  hoverProjects: { type: "boolean", label: "Hover card on project titles", short: "On project titles", hint: "Actions, activity and the project's own colour", default: true },
  hoverAbovePins: { type: "boolean", label: "Hover cards above kept cards", short: "Above Kept Cards", hint: "A card from the sidebar opens over cards kept on top", default: true },
  hoverComposer: { type: "boolean", label: "Hover card composer", short: "Composer", hint: "A small box that sends a message to the thread", default: true },
  hoverDelay: { type: "number", label: "Hover card delay (ms)", short: "Delay", hint: "How long to rest on a row before it opens", unit: "ms", default: 300, min: 0, max: 800 },
  hoverWidth: { type: "number", label: "Hover card width (px)", short: "Width", hint: "How wide the card opens", unit: "px", default: 420, min: 320, max: 640 },
  hoverActionLabels: { type: "boolean", label: "Text on hover card actions", short: "Action text", hint: "Each action's name beside its icon", default: false },
  hoverActionsInBar: { type: "boolean", label: "Actions in the drag bar", short: "On floating cards", hint: "A floating card keeps its actions in its drag bar, on the right", default: true },
  hoverActionOrder: { type: "string", label: "Hover card action order", short: "Action order", hint: "The order of the actions on the card", default: "float,settle,folder,pin,super,rename,split,more" },
  hoverActionsOff: { type: "string", label: "Hover card actions left out", short: "Actions left out", hint: "Actions the card does not show", default: "" },
  hoverSectionOrder: { type: "string", label: "Hover card row order", short: "Row order", hint: "The order of the rows on the card", default: "actions,title,messages,composer,location,times,ports" },
  hoverActions: { type: "boolean", label: "Hover card actions", short: "Actions", hint: "Float, Pin, Super Pin, Settle, Rename, Split and the full menu", default: true },
  hoverLocation: { type: "boolean", label: "Hover card location", short: "Location", hint: "Project, branch, folder and host", default: true },
  hoverChanges: { type: "boolean", label: "Hover card changes and PRs", short: "Changes and PRs", hint: "Uncommitted changes, and pull requests you can expand", default: true },
  hoverReply: { type: "boolean", label: "Hover card last messages", short: "Last messages", hint: "The thread's latest messages, in a small timeline", default: true },
  hoverMessages: { type: "number", label: "Hover card messages", short: "Messages shown", hint: "How many of the latest messages the timeline holds", unit: "", default: 14, min: 1, max: 20 },
  hoverComposerRows: { type: "number", label: "Hover card composer height", short: "Composer rows", hint: "How many rows the empty box starts with, 1 to 5", unit: "", default: 2, min: 1, max: 5 },
  hoverMessageLines: { type: "number", label: "Hover card message lines", short: "Lines per message", hint: "A longer message is cut off after this many lines", unit: "", default: 2, min: 1, max: 12 },
  hoverMessageTip: { type: "boolean", label: "Hover card full messages", short: "Full message on hover", hint: "Resting on a message shows all of it, formatted, beside the card", default: true },
  hoverMessagesUnit: {
    type: "select",
    label: "Hover card messages height measured in",
    short: "Measured in",
    hint: "A share of the window, or a set number of pixels",
    default: "view",
    options: ["view", "pixels"],
    experimental_optionLabels: { view: "VH", pixels: "PX" },
  },
  hoverMessagesView: { type: "number", label: "Hover card messages height (% of window)", short: "Max height", hint: "A taller timeline scrolls inside the card", unit: "vh", default: 33, min: 10, max: 90 },
  hoverMessagesHeight: { type: "number", label: "Hover card messages height (px)", short: "Max height", hint: "A taller timeline scrolls inside the card", unit: "px", default: 400, min: 80, max: 640 },
  hoverFamily: { type: "boolean", label: "Hover card thread list", short: "Thread list", hint: "A pill on the title row opens that part of the sidebar", default: true },
  hoverListProject: { type: "boolean", label: "Hover card list open on projects", short: "Open on project cards", hint: "A project card starts with its threads showing", default: true },
  hoverListThread: { type: "boolean", label: "Hover card list open on threads", short: "Open on thread cards", hint: "A thread card starts with its children showing", default: false },
  hoverListView: { type: "number", label: "Hover card list height (% of window)", short: "List height", hint: "A longer list scrolls inside the card", unit: "vh", default: 50, min: 10, max: 90 },
  hoverPorts: { type: "boolean", label: "Hover card ports", short: "Ports", hint: "Open or stop a thread's ports", default: true },
  hoverTimes: { type: "boolean", label: "Hover card activity", short: "Activity", hint: "Updated, created, turns, context and tokens", default: true },
  autoSettleMerged: { type: "boolean", label: "Settle when the pull request closes", short: "Settle on merged PR", hint: "A thread whose pull request merged or closed after its last work", default: false },
  autoSettleQuiet: { type: "boolean", label: "Settle quiet threads", short: "Settle quiet threads", hint: "Nothing new for a while, and no open pull request", default: false },
  autoCollapse: { type: "boolean", label: "Collapse settled projects", short: "Collapse settled projects", hint: "A project folds once everything in it has been settled for a while", default: false },
  autoCollapseHours: { type: "number", label: "Collapse after (hours)", short: "Collapse after", hint: "How long a project's threads must all stay settled", unit: "h", default: 6, min: 1, max: 720 },
  autoSettleDays: { type: "number", label: "Quiet for (days)", short: "Quiet for", hint: "How long a thread can sit with nothing new before it settles", unit: "d", default: 7, min: 1, max: 90 },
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
  /** A project's folders, all of them. */
  | { kind: "folders"; projectId: string; folders: Folder[] }
  /** A thread sent to a folder, or out of one (null). */
  | { kind: "file"; id: string; folder: FolderId | null }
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
  role: "user" | "agent" | "question" | "answered" | "relay" | "notice" | "failed" | "queued";
  text: string;
  answer?: string;
  label?: string;
  fromThread?: string;
  attached?: string;
  /** On a queued message: bb's id for it, and when it is due if it was scheduled. */
  queuedId?: string;
  sendAt?: number;
  at: number | null;
  seq: number | null;
};

/** The longest message the card's composer sends. */
export const MAX_SEND_LENGTH = 20_000;
export const MAX_SEND_ATTACHMENTS = 10;
const MAX_ATTACHMENT_FIELD = 4096;

/** A file bb has uploaded for a message, as its send takes it. */
export type SendAttachment = {
  type: "localFile" | "localImage";
  path: string;
  name: string;
  mimeType?: string;
  sizeBytes?: number;
  sourceProjectId?: string;
};

/** Keeps only the fields a send takes; anything malformed throws. */
export function readSendAttachments(value: unknown): SendAttachment[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_SEND_ATTACHMENTS) throw new Error("Expected attachments");
  const field = (entry: unknown) => typeof entry === "string" && entry.length > 0 && entry.length <= MAX_ATTACHMENT_FIELD;
  return value.map((raw) => {
    const item = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
    if ((item.type !== "localFile" && item.type !== "localImage") || !field(item.path) || !field(item.name)) throw new Error("Expected an attachment");
    if (item.mimeType !== undefined && !field(item.mimeType)) throw new Error("Expected a file type");
    if (item.sourceProjectId !== undefined && !field(item.sourceProjectId)) throw new Error("Expected a project");
    if (item.sizeBytes !== undefined && (typeof item.sizeBytes !== "number" || !Number.isSafeInteger(item.sizeBytes) || item.sizeBytes < 0)) throw new Error("Expected a size");
    return {
      type: item.type,
      path: item.path as string,
      name: item.name as string,
      ...(item.mimeType === undefined ? {} : { mimeType: item.mimeType as string }),
      ...(item.sizeBytes === undefined ? {} : { sizeBytes: item.sizeBytes }),
      ...(item.sourceProjectId === undefined ? {} : { sourceProjectId: item.sourceProjectId as string }),
    };
  });
}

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

/** What a drop does, one switch each; a drop that needs a switched-off kind is refused whole. */
export const DRAG_KINDS = ["nest", "children", "unnest", "order", "sections", "super", "projects"] as const;
export type DragKind = (typeof DRAG_KINDS)[number];
export const DRAG_SETTINGS = { nest: "dragNest", children: "dragChildren", unnest: "dragUnnest", order: "dragOrder", sections: "dragSections", super: "dragSuper", projects: "dragProjects" } as const;

export const SECTIONS = ["pinned", "active", "settled"] as const;
export type BuiltinSection = (typeof SECTIONS)[number];
/** A folder the reader made in one project; its id is letters only, so it fits a section's fold key. */
export type FolderId = `f${string}`;
/** One of the three sections every project has, or one of the project's own folders. */
export type Section = BuiltinSection | FolderId;
const FOLDER_ID = /^f[a-z]{4,15}$/;
export const isFolderId = (value: unknown): value is FolderId => typeof value === "string" && FOLDER_ID.test(value);
export const isBuiltinSection = (value: unknown): value is BuiltinSection => (SECTIONS as readonly unknown[]).includes(value);
export const isSection = (value: unknown): value is Section => isBuiltinSection(value) || isFolderId(value);
export const newFolderId = (): FolderId => `f${Array.from({ length: 10 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join("")}`;

/** How many threads can sit in folders across every project. */
export const MAX_FILED = 5000;

/** A folder: its name, its icon (a key of `FOLDER_ICONS`), and whether it keeps its name with Section Names off. */
export type Folder = { id: FolderId; name: string; icon: string; titled: boolean };
export const MAX_FOLDERS = 40;
export const MAX_FOLDER_NAME = 40;
export const FOLDER_ICON_KEYS = ["folder", "star", "flag", "bookmark", "tag", "bolt", "heart", "box", "clock", "code", "book", "bug"] as const;
export const isFolder = (value: unknown): value is Folder => {
  if (typeof value !== "object" || value === null) return false;
  const { id, name, icon, titled } = value as Record<string, unknown>;
  return isFolderId(id) && typeof name === "string" && name.trim().length > 0 && name.length <= MAX_FOLDER_NAME && (FOLDER_ICON_KEYS as readonly unknown[]).includes(icon) && typeof titled === "boolean";
};

/** One project's sections: their order, which are off, and which start folded. */
export type SectionConfig = { order: Section[]; off: Section[]; folded: Section[] };
/** Adds or removes a section from a list. Only Settled and folders can start folded, so anything else folded is dropped on the way. */
export function withSection(config: SectionConfig, list: "off" | "folded", section: Section, on: boolean): SectionConfig {
  const without = config[list].filter((item) => item !== section);
  const next = { ...config, [list]: on ? [...without, section] : without };
  return { ...next, folded: next.folded.filter((item) => item === "settled" || isFolderId(item)) };
}

/**
 * A config with the project's folders in it: folders it does not name join after Active, and names of folders that are
 * gone are dropped.
 */
export function withFolders(config: SectionConfig, folders: readonly Folder[] | undefined): SectionConfig {
  const ids = new Set((folders ?? []).map((folder) => folder.id));
  const keep = (section: Section) => isBuiltinSection(section) || ids.has(section as FolderId);
  const order = config.order.filter(keep);
  const missing = (folders ?? []).map((folder) => folder.id).filter((id) => !order.includes(id));
  if (missing.length) order.splice(order.indexOf("active") + 1, 0, ...missing);
  if (!missing.length && order.length === config.order.length && config.off.every(keep) && config.folded.every(keep)) return config;
  return { order, off: config.off.filter(keep), folded: config.folded.filter(keep) };
}

export const DEFAULT_SECTIONS: SectionConfig = { order: [...SECTIONS], off: [], folded: ["settled"] };
/** The key in `projects.sections` that every project without its own config follows. */
export const ALL_PROJECTS = "__all";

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
  /** Project order, projects left out of the list, each project's own sections, colours and folders. */
  projects: { order: string[]; omitted: string[]; sections: Record<string, SectionConfig>; colors: Record<string, string>; folders?: Record<string, Folder[]> };
  /** Top-level thread id to the folder of its project it was sent to. */
  filed?: Record<string, FolderId>;
};

export const EMPTY_STATE: SavedState = { pins: [], folds: [], superPins: [], settled: {}, auto: [], order: {}, projects: { order: [], omitted: [], sections: {}, colors: {} } };

/** The extra height of a row in Full density, for its second line. */
export const FULL_EXTRA = 16;

/** The most groups that can differ from their default: saved values are bounded. */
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
