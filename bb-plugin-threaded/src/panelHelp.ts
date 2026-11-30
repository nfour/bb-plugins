// What each setting's (?) card says: one plain sentence, what each state or choice does, and a note when one helps. Pure.
// Words here are scanned by the build, so a word that is also a utility class is reworded.
import { STATE_WORDS, type SettingKey } from "./panelLayout.ts";
import { SETTINGS, type BooleanKey } from "./shared.ts";

export type HelpNote = { lead: string; points?: readonly (readonly [string, string])[]; note?: string };

type Raw = { lead: string; on?: string; off?: string; options?: Record<string, string>; note?: string };

const NOTES: Partial<Record<SettingKey, Raw>> = {
  // Sidebar
  groupDivider: { lead: "A line that separates Needs You and Super Pins from your projects.", on: "The line is drawn", off: "Projects follow straight on" },
  showMenu: { lead: "Adds a way to open these settings from any thread's menu.", on: "Listed in the thread menu", off: "Open them from BB's settings page" },
  spinner: {
    lead: "The circle that marks a working thread, everywhere Threaded shows one.",
    options: { bb: "BB's own spinner", arc: "A short arc turning", orbit: "A dot circling a track", breathe: "A dot that swells and settles", dots: "Small dots in turn" },
  },
  phaseLines: { lead: "How the path to a working thread looks while it works.", on: "Fades between the project colour and a dimmer blend", off: "Stays in the project colour", note: "Your system's reduced motion setting turns this off." },
  phaseSpeed: { lead: "How long one fade down and back takes. 100% is a cycle every 2.4 seconds; 200% twice as fast." },
  phaseStrength: { lead: "How far the colour falls at the bottom of each cycle. 0% barely moves; 100% fades all the way to the line colour." },
  phaseStyle: {
    lead: "How the colour moves between frames.",
    options: { stepped: "About 7 changes a second: looks the same on a slow fade, and costs far fewer frames", smooth: "Every frame: softer, and more work while anything is working" },
  },
  phaseVariant: {
    lead: "The shape of each cycle.",
    options: { pulse: "One slow fade down and back", beat: "Two quick dips, then a rest", blink: "Switches between bright and dim", wave: "The fade travels down a working path, row after row" },
  },
  phaseGlow: { lead: "A soft light around working lines and waiting icons, in the project's colour.", on: "Lines and icons glow as they phase", off: "Flat colour only", note: "Draws a little more on every frame of the animation." },
  phaseGlowSize: { lead: "How far the glow spreads around each line and icon. 25% is a soft halo; 100% a wide one." },
  phaseFade: { lead: "When a thread stops working, its lines, rings and project line ease back to their resting colour over this time instead of switching off. 0 switches at once." },
  foldMotion: { lead: "How threads and sections open and shut.", on: "They slide", off: "They change at once" },
  // Search
  searchBox: { lead: "A box that narrows the list as you type.", on: "The box is in the sidebar", off: "No box, and the list shows everything" },
  noticesBox: { lead: "A bell with an unseen count, opening a list of BB notifications.", on: "New notifications are recorded and listed", off: "No bell, and nothing new is recorded", note: "BB keeps no history, so the list starts from when this was first on. Any plugin that sends through BB appears here." },
  noticesTwoRows: { lead: "How much each notification shows in the list.", on: "Project, parents and thread on one line, the message below", off: "Title, message and time on one line" },
  noticesColor: { lead: "The colour behind the notifications list and its bell.", note: "Until you pick one, it matches the bell button." },
  noticesRows: { lead: "How many notifications the open box shows; more scroll inside it." },
  noticesTipWidth: { lead: "How wide a notification opens when you rest on its row." },
  searchPlace: { lead: "Which end of the sidebar the box sits at.", options: { bottom: "Under the list", top: "Above the list" } },
  // Needs You
  needsYou: { lead: "A section for threads waiting on your answer, or failed and unread.", on: "Listed at the top of the sidebar", off: "They only show their status in their projects" },
  needsTitle: { lead: "What the section's header shows.", on: "Icon and name", off: "Just the icon" },
  // Super Pins
  dragNest: { lead: "Dropping a thread on the middle of another row.", on: "It becomes that thread's child", off: "Nothing happens there", note: "A thread never goes under one of its own children." },
  dragChildren: { lead: "Dropping a thread on the top or bottom edge of a child row.", on: "It joins that parent, at that spot, and the children keep that order", off: "Nothing happens there" },
  dragUnnest: { lead: "Dropping a child on a section, a folder or between top-level rows.", on: "It leaves its parent and becomes top-level", off: "A child stays under its parent: such drops are refused" },
  dragOrder: { lead: "Dropping a thread between rows of the section it is in.", on: "Pinned, a folder and a manual Active keep that order", off: "Order only changes through the sort", note: "Alt with an arrow key is the same move." },
  dragSections: { lead: "Dropping a thread in another section or a folder.", on: "Pinned pins it, Settled settles it, a folder files it, Active brings it back", off: "Use the buttons and menus for these" },
  dragSuper: { lead: "Dragging into, within or out of Super Pins.", on: "Adds, reorders or removes a Super Pin", off: "Use the Super Pin button" },
  dragProjects: { lead: "Dragging a project title.", on: "Moves the whole project", off: "Projects stay where they are" },
  superPinsOn: { lead: "Your most important threads, at the top across every project.", on: "Section and Super Pin actions are available", off: "Pinned threads return to normal rows", note: "Your Super Pins are kept for when you turn it back on." },
  superTitle: { lead: "What the section's header shows.", on: "Icon and name", off: "Just the icon" },
  superStubs: { lead: "What a super-pinned thread leaves behind in its project.", on: "A greyed row; a click goes to the Super Pins row", off: "Nothing, it only shows in Super Pins" },
  // Projects
  projectIcons: { lead: "The picture beside each project's name.", on: "The project's icon, or its first letter", off: "Just the name" },
  showCounts: { lead: "How many threads each project holds.", on: "A number on the project's title", off: "No number", note: "Sections always show theirs." },
  activeSort: {
    lead: "The order of a project's Active section.",
    options: { manual: "Your drag order, with new threads on top", recent: "Latest activity first: the last turn, or the last time it needed you", waiting: "Longest waiting first", created: "Newest thread first" },
  },
  sectionNames: { lead: "How section headers are labelled.", on: "Icon and name", off: "Just the icon; point at it for the name" },
  capSections: { lead: "Limits how tall a long section gets.", on: "It scrolls inside its own box", off: "It takes all the height it needs" },
  capUnit: { lead: "How the section limit is measured.", options: { view: "A share of the window, so it follows the window's size", pixels: "The same height at any window size" } },
  capView: { lead: "The tallest a section gets, as a share of the window." },
  capPixels: { lead: "The tallest a section gets, in pixels." },
  // Threads
  density: { lead: "How much each row shows.", options: { compact: "One line: title and status", full: "A second line with branch and age" } },
  rowHeight: { lead: "How tall each thread row is.", note: "Hover card lines use the same height." },
  indent: { lead: "How far each level of children steps in.", note: "Guide lines follow it." },
  rowButtons: { lead: "What a row shows at its right end when you point at it.", on: "Pin and Settle buttons", off: "Its status stays, and the hover card has the buttons" },
  finishedUnread: { lead: "BB marks a finished turn unread only on threads that notify you of everything; child threads default to questions only.", on: "A turn that ended since you last opened the thread shows the unread dot", off: "Only what BB marks unread", note: "Opening the thread on any device clears it. A thread you have never opened never shows it, and a child thread shows it only when you prompted it last." },
  finishedAway: { lead: "BB counts an open thread as read even while its window is in the background.", on: "A turn that ends while the window is not focused shows Finished until you come back to the window", off: "An open thread never shows Finished" },
  showPorts: { lead: "Dev servers each thread has listening.", on: "A port badge on the row", off: "No badge", note: "Read when a thread starts or stops, never on a timer." },
  stickWorking: { lead: "What a working thread does in a box that scrolls.", on: "Stays at the top once you scroll past it", off: "Scrolls away like any row", note: "Needs a section or child cap to be on." },
  guideLines: { lead: "Lines that connect a thread to its children.", on: "Drawn, and a working thread's line takes its project colour", off: "Children are only indented" },
  peekProjects: { lead: "What a folded project shows.", on: "Its top-level threads with a status you pick, and the one you have open, stay listed under its title on their own, without section headers. A busy or open child leaves the project folded", off: "Nothing until you unfold it", note: "Uses the same statuses as children. The chevron stays folded." },
  peekProjectStatusesOff: { lead: "Which statuses keep a top-level thread listed under its folded project.", note: "Separate from the children's list. Unread starts off here too." },
  peekStatusesOff: { lead: "Which statuses keep a child listed under its folded parent.", note: "Unread includes Finished. Unread starts off: it only clears when you open the thread, so it would hold a folded parent open for every thread that runs by itself." },
  peekChildren: { lead: "What a folded thread shows of its children.", on: "The children with a status you pick, or with such a child under them, stay listed", off: "None until you unfold it", note: "The chevron stays folded: unfolding shows the rest." },
  pinnedChildren: { lead: "Whether pinning a child keeps it listed under its folded parent.", on: "Pinned children stay listed, with the threads above them when nested deeper", off: "They fold away like the others", note: "Unfolded, pinned children are always first. A folded project or section still hides them." },
  expandOnChild: { lead: "What a folded thread does when a child is created in it.", on: "It unfolds to show the new child", off: "It stays folded and its pill shows the activity", note: "Only that thread opens. A folded project, section or grandparent stays as you left it." },
  countNested: { lead: "What the number on a parent's fold button counts.", on: "Children and everything under them", off: "Only its direct children" },
  capChildren: { lead: "Limits how tall a parent's list of children gets.", on: "They scroll inside their own box", off: "They take all the height they need" },
  capChildUnit: { lead: "How the child limit is measured.", options: { view: "A share of the window, so it follows the window's size", pixels: "The same height at any window size" } },
  capChildView: { lead: "The tallest a list of children gets, as a share of the window." },
  capChildPixels: { lead: "The tallest a list of children gets, in pixels." },
  activityFade: { lead: "Thread and project titles drift to one colour the longer they sit quiet.", on: "Quiet titles fade", off: "Titles keep their colour", note: "Any new activity brings a title straight back." },
  rowActiveColor: { lead: "The highlight on the thread you have open.", note: "Until you pick one, it follows the theme's text colour." },
  rowActiveAlpha: { lead: "How strongly the open thread's colour shows over the sidebar." },
  rowHoverColor: { lead: "The highlight on the row under your pointer.", note: "Until you pick one, it follows the theme's text colour." },
  projectRuleAlpha: { lead: "How strongly the line from a project's title to its pill shows. At 0 it is gone while the project is quiet." },
  projectRuleLive: { lead: "The line from a project's title to its pill while something in the project is working.", on: "In the project's colour, phasing like the working guide lines", off: "Stays grey, at its usual strength" },
  projectRuleLiveAlpha: { lead: "How strongly the line shows in the project's colour while the project works." },
  rowHoverAlpha: { lead: "How strongly the hover colour shows over the sidebar." },
  fadeColor: { lead: "The colour quiet titles end up at.", note: "Until you pick one, it dims with the theme." },
  fadeHours: { lead: "How long a thread stays quiet before its title is fully faded." },
  // Hover Card
  hoverCard: { lead: "A card with a thread's details and actions when you rest on its row.", on: "Opens on rows", off: "No hover cards" },
  hoverChildCards: { lead: "A second card for a thread in an open card's list, beside that card.", on: "Rows in a card's list open their own card; both stay while you point at either", off: "Only the sidebar's rows open cards" },
  hoverProjects: { lead: "A card for the project when you rest on its title.", on: "Its actions, activity and colour", off: "Only threads get a card" },
  hoverAbovePins: { lead: "Where a card from the sidebar opens when cards are kept on top.", on: "Over the kept cards", off: "Under the kept cards" },
  hoverDelay: { lead: "How long to rest on a row before its card opens." },
  hoverWidth: { lead: "How wide the card opens." },
  hoverActionLabels: { lead: "Whether each action shows its name.", on: "An icon and its name", off: "Icons only, with the name when you point at it" },
  hoverActionsInBar: { lead: "Where a floating card keeps its actions.", on: "In the drag bar, on the right, leaving more room for the card", off: "In their own row, where Rows puts them" },
  hoverActionOrder: { lead: "The order of the actions on the card." },
  hoverActionsOff: { lead: "Actions the card leaves out." },
  hoverSectionOrder: { lead: "The order of the card's rows, top to bottom." },
  hoverActions: { lead: "Float, Pin, Super Pin, Settle, Rename, Split and the full menu.", on: "A row of actions on the card", off: "No actions row" },
  hoverTimes: { lead: "Updated, created, turns, context and tokens.", on: "Shown on the card", off: "Left off" },
  hoverLocation: { lead: "Project, branch, folder and host.", on: "Shown on the card", off: "Left off" },
  hoverChanges: { lead: "Uncommitted changes, and pull requests you can expand.", on: "Shown on the card", off: "Left off" },
  hoverFamily: { lead: "The pill on the card's title row opens that part of the sidebar: a project's sections and threads, or a thread's children.", on: "The pill, and its list under the title", off: "No pill and no list" },
  hoverListProject: { lead: "Whether a project card opens with its list showing.", on: "Open when the card opens", off: "Closed until you press the pill" },
  hoverListThread: { lead: "Whether a thread card opens with its children showing.", on: "Open when the card opens", off: "Closed until you press the pill" },
  hoverListView: { lead: "The tallest the card's list gets, as a share of the window.", note: "A longer list scrolls inside the card. Section and child caps still apply inside it." },
  hoverPorts: { lead: "Open or stop a thread's ports.", on: "Shown on the card", off: "Left off" },
  hoverReply: { lead: "A small timeline of the thread's latest messages.", on: "Shown on the card", off: "Left off" },
  hoverMessages: { lead: "How many of the latest messages the card shows." },
  hoverMessagesUnit: { lead: "How the message list's limit is measured.", options: { view: "A share of the window, so it follows the window's size", pixels: "The same height at any window size" } },
  hoverMessagesView: { lead: "The tallest the message list gets, as a share of the window.", note: "Taller lists scroll inside the card." },
  hoverMessagesHeight: { lead: "The tallest the message list gets.", note: "Taller lists scroll inside the card." },
  hoverComposerRows: { lead: "How tall the empty box starts. It still grows as you type." },
  hoverMessageLines: { lead: "How much of each message shows before it is cut off." },
  hoverMessageTip: { lead: "The whole message when you rest on it.", on: "Opens formatted, beside the card", off: "Only the cut-off lines" },
  hoverComposer: { lead: "A small box on the card that sends a message to the thread.", on: "On the card", off: "No box" },
  // Automation
  cleanOnSettle: { lead: "What settling a thread by hand does to what it left open.", on: "Closes its terminals and stops the ports it started", off: "Leaves them as they are", note: "Ports stay while another thread is working in the same checkout." },
  autoSettleMerged: { lead: "A thread whose pull request merged or closed after its last work.", on: "Moves to Settled", off: "Stays where it is", note: "Checked a little after threads finish turns, and once a day." },
  autoSettleQuiet: { lead: "A thread with nothing new for a while, and no open pull request.", on: "Moves to Settled", off: "Stays where it is", note: "Checked a little after threads finish turns, and once a day." },
  autoCollapse: { lead: "Folds a project once every thread in it has been settled for a while.", on: "Quiet projects fold by themselves", off: "Projects stay as you left them", note: "Reopen one and it stays open until something in it is settled again and the wait passes." },
  autoCollapseHours: { lead: "How long a project's threads must all stay settled before it folds." },
  autoSettleDays: { lead: "How long a thread can sit with nothing new before it settles." },
};

const NOUNS = { project: "Project titles", section: "Section names", thread: "Thread titles" } as const;

const textNote = (part: string, noun: string): Raw | null => {
  switch (part) {
    case "Color":
      return { lead: `The colour of ${noun.toLowerCase()}.`, note: "Until you pick one, it follows the theme." };
    case "Font":
      return { lead: `The typeface of ${noun.toLowerCase()}.`, options: { default: "Follows BB", sans: "Clean, without serifs", serif: "Book style", mono: "Every letter the same width", soft: "Soft letter ends", custom: "Any font on this device, by name" } };
    case "FontName":
      return { lead: "The name of a font installed on this device.", note: "If it is missing, the text uses BB's font." };
    case "Weight":
      return { lead: `How heavy ${noun.toLowerCase()} are.`, note: "Default keeps this row's usual weight." };
    case "Case":
      return { lead: `How the letters of ${noun.toLowerCase()} show.`, options: { asis: "Exactly as named", words: "First Letter Of Each Word", caps: "ALL LETTERS LARGE", minis: "Capitals, with small letters as smaller capitals", lower: "all letters small" }, note: "The name itself does not change." };
    default:
      return null;
  }
};

const rawFor = (key: SettingKey): Raw | null => {
  if (NOTES[key]) return NOTES[key]!;
  const match = /^(project|section|thread)(Color|FontName|Font|Weight|Case)$/.exec(key);
  return match ? textNote(match[2]!, NOUNS[match[1] as keyof typeof NOUNS]) : null;
};

/** The card for a setting; one with no written note falls back to its hint. */
export function helpFor(key: SettingKey): HelpNote {
  const setting = SETTINGS[key] as { hint?: string; type: string; experimental_optionLabels?: Record<string, string> };
  const raw = rawFor(key);
  if (!raw) return { lead: setting.hint ?? "" };
  const points: (readonly [string, string])[] = [];
  if (setting.type === "boolean" && raw.on && raw.off) {
    const [on, off] = STATE_WORDS[key as BooleanKey];
    points.push([on, raw.on], [off, raw.off]);
  }
  if (raw.options) {
    for (const [option, text] of Object.entries(raw.options)) points.push([setting.experimental_optionLabels?.[option] ?? option, text]);
  }
  return { lead: raw.lead, ...(points.length ? { points } : null), ...(raw.note ? { note: raw.note } : null) };
}

/** Settings whose title alone could be misread: their one sentence sits under the title, and the (?) keeps the detail. */
export const DESCRIBED: ReadonlySet<SettingKey> = new Set<SettingKey>([
  "groupDivider", "showMenu", "spinner", "phaseLines", "phaseStyle", "phaseVariant", "phaseGlow",
  "needsTitle", "superTitle", "superStubs",
  "activeSort", "sectionNames", "capSections", "capUnit",
  "density", "rowButtons", "finishedUnread", "finishedAway", "showPorts", "stickWorking", "guideLines", "peekChildren", "peekProjects", "pinnedChildren", "expandOnChild", "countNested", "capChildren", "capChildUnit",
  "rowActiveColor", "rowActiveAlpha", "rowHoverColor", "rowHoverAlpha",
  "activityFade", "fadeColor", "fadeHours",
  "hoverProjects", "hoverAbovePins", "hoverDelay",
  "hoverActions", "hoverTimes", "hoverLocation", "hoverChanges", "hoverFamily", "hoverPorts",
  "hoverReply", "hoverMessages", "hoverMessagesUnit", "hoverMessagesView", "hoverMessagesHeight", "hoverMessageLines", "hoverMessageTip", "hoverComposer",
  "cleanOnSettle", "autoSettleMerged", "autoSettleQuiet", "autoSettleDays", "autoCollapse", "autoCollapseHours",
]);
