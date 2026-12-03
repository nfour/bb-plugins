import { activityAt } from "./activity";
import { FLOAT_ICON, isPinnedKey, subscribePins } from "./PinnedCard";
import { phaseFadeMs } from "./phaseLook";
import { StatusMark, ThreadStatus } from "./Spinner";
import { createContext, memo, useCallback, useContext, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type MouseEvent, useId } from "react";
import {
  ThreadTitle,
  experimental_ThreadRowMetadata as RowMetadata,
  useBbNavigate,
  useSettings,
  useSidebarThreadShortcut,
  type PluginSidebarThread,
} from "@get-bb/plugin-sdk/app";
import { monogram } from "./icons";
import { smallCapsRuns } from "./smallCaps";
import { projectLook } from "./typography";
import { activityLabel, activityPaint, NOTHING, pillKinds, readActivity, showsTopStatus } from "./projectActivity";
import type { ThreadLimit } from "./shared";
import { fadePaint, projectFadeKey, threadFadeKey } from "./fade";
import { guideBackground, guidePaint, onPath, QUIET, type Paint } from "./guides";

/** Whose lines a list draws: the sidebar's, or a card list's own. */
export const GuidePaintOf = createContext(guidePaint);
import { syncPhase } from "./phase";
import { SECTION_TITLES, ageLabel, statusWord, type Section } from "./layout";
import { isBuiltinSection, type BuiltinSection, type Folder } from "./shared";
import { folderIconPath } from "./folderIcons";
import type { Store } from "./store";

type ListStore = Store<PluginSidebarThread>;
export type Toggle = (key: string, foldedByDefault: boolean, folded: boolean) => void;

// Written in two parts: the build reads the bare word as a utility class and makes it a page-wide rule.
export const UNSEEN = { ["aria-" + "hid" + "den"]: "true" };

const Chevron = memo(function Chevron({ folded }: { folded: boolean }) {
  return (
    <svg className="threaded-chevron" data-folded={folded || undefined} viewBox="0 0 16 16" {...UNSEEN}>
      <path d="M6 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
});

export const SECTION_PATHS: Record<BuiltinSection, string> = {
  pinned: "M9.5 2.5l4 4-2.5 1-2 3-1 1-5-5 1-1 3-2zM5.5 10.5L2.5 13.5",
  active: "M1.5 8h3l2-5 3 10 2-5h3",
  settled: "M3 8.5l3.5 3.5L13 4.5",
};

/** A section's or folder's icon outside the list: settings rows and the card's folder chips. */
export const PathGlyph = ({ path }: { path: string }) => (
  <svg viewBox="0 0 16 16" width="14" height="14" {...UNSEEN}>
    <path d={path} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

function SectionIcon({ section, folder }: { section: Section; folder?: Folder }) {
  const path = folder ? folderIconPath(folder.icon) : isBuiltinSection(section) ? SECTION_PATHS[section] : folderIconPath("folder");
  return (
    <svg className="threaded-section-icon" viewBox="0 0 16 16" {...UNSEEN}>
      <path d={path} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export const IconsOn = createContext(true);
export const NamesOn = createContext(true);
/** Which of "project section thread" are in Small Caps. A string, so an unrelated settings change wakes no row. */
export const SmallCapsOn = createContext("");

export function SmallCaps({ text }: { text: string }) {
  return <>{smallCapsRuns(text).map((run, index) => (run.small ? <span key={index} className="threaded-small-letters">{run.text}</span> : run.text))}</>;
}
export const SuperTitleOn = createContext(true);
export const NeedsTitleOn = createContext(true);
export const CountsOn = createContext(false);

export function ProjectIcon({ projectId, title }: { projectId: string; title: string }) {
  const on = useContext(IconsOn);
  const [missing, setMissing] = useState(false);
  if (!on) return null;
  if (missing) return <span className="threaded-mono">{monogram(title)}</span>;
  return <img className="threaded-icon" src={`/api/v1/plugins/threaded/http/project-icon?projectId=${encodeURIComponent(projectId)}`} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setMissing(true)} />;
}

const NO_SUBSCRIPTION = () => () => {};

/**
 * The one fold control, on project titles, sections and threads. An empty ring, or one filled circle per kind of status
 * folded inside: a notice to look there, so no counts per kind. Only a folded one listens, and only to its own line.
 */
export const FoldPill = memo(function FoldPill({ foldKey, count, folded, name, toggle, packed }: { foldKey: string; count?: number; folded: boolean; name?: string; toggle?: Toggle; packed?: string }) {
  const top = showsTopStatus(foldKey);
  // `packed` is a card's own list; the sidebar's folds read their line from the paint.
  const live = (folded || top) && packed === undefined;
  const subscribe = useCallback((listener: () => void) => (live ? activityPaint.subscribe(foldKey, listener) : NO_SUBSCRIPTION()), [foldKey, live]);
  const painted = useSyncExternalStore(subscribe, () => (live ? activityPaint.get(foldKey) : NOTHING));
  const activity = readActivity(packed ?? painted);
  const kinds = pillKinds(activity, top);
  const note = activityLabel(activity);
  const body = (
    <>
      <span className="threaded-pill-marks" {...(note ? { role: "img", "aria-label": note, "data-threaded-tip": note } : null)}>
        {kinds.length ? kinds.map((kind) => <i key={kind} className="threaded-pill-mark" data-status={kind}><StatusMark kind={kind} /></i>) : <i className="threaded-pill-mark" />}
      </span>
      {count === undefined ? null : <span className="threaded-pill-count">{count}</span>}
      <Chevron folded={folded} />
    </>
  );
  if (!toggle) return <span className="threaded-pill">{body}</span>;
  return (
    <button type="button" className="threaded-pill" aria-expanded={!folded} aria-label={`${folded ? "Show" : "Fold"} ${name ?? "child threads"}${note ? `, ${note}` : ""}`} onClick={() => toggle(foldKey, true, folded)}>
      {body}
    </button>
  );
});

/** The icon already says these, so a row leaves the word out. */
const QUIET_WORDS: ReadonlySet<string> = new Set(["work", "task"]);

/** A row's status word; a thread waiting on the reader also says for how long. */
function StatusLabel({ status, thread, now }: { status: ReturnType<typeof statusWord>; thread: Parameters<typeof activityAt>[0]; now: number }) {
  const since = status.tone === "ask" ? thread.latestAttentionAt ?? thread.updatedAt : undefined;
  return (
    // `data-threaded-at` lets `ages.ts` keep the age current without rendering the row.
    <span className="threaded-status" data-tone={status.tone} data-threaded-at={status.tone === "quiet" ? activityAt(thread) : undefined}>
      {status.word}
      {since ? <span className="threaded-status-age" data-threaded-at={since}>{ageLabel(since, now)}</span> : null}
    </span>
  );
}

const GROUP_MARKS = {
  super: "M8 2.2l1.8 3.7 4 .6-2.9 2.8.7 4L8 11.4l-3.6 1.9.7-4L2.2 6.5l4-.6z",
  needs: "M8 1.8c-2.4 0-4.1 1.4-4.3 3.6h2.4c.1-1 .8-1.6 1.9-1.6s1.8.6 1.8 1.5c0 .8-.5 1.3-1.4 1.8-1.3.8-1.6 1.6-1.6 2.9v.5h2.4v-.3c0-.8.3-1.2 1.3-1.8 1.1-.7 1.9-1.6 1.9-3.1 0-2.2-1.8-3.5-4.4-3.500zm-1.300 9.900v2.500h2.600v-2.500z",
};

/** Where the small pin sits on the Super Pins star. */
const PIN_ON_STAR = { x: 7.2, y: 6.4, width: 9.6, height: 9.6, viewBox: "0 0 16 16" };
const SMALL_PIN = "M5.5 2h5v1.2l-.8.6v3.4l2 2v1.300H8.700V14L8 15l-.7-1v-3.500H4.300V9.200l2-2V3.800l-.8-.6z";

/** On a thread whose hover card is floating. Every row listens, but only the row whose answer changed renders. */
function FloatMark({ id }: { id: string }) {
  const floating = useSyncExternalStore(subscribePins, () => isPinnedKey(id));
  return floating ? <span className="threaded-float-mark" data-threaded-tip="Floating card">{FLOAT_ICON}</span> : null;
}

/** A pinned child is first under its parent, where no Pinned header says so. */
const PinMark = () => (
  <span className="threaded-pin-mark" role="img" aria-label="Pinned" data-threaded-tip="Pinned">
    <svg viewBox="0 0 16 16" {...UNSEEN}><path d={SECTION_PATHS.pinned} fill="currentColor" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
  </span>
);

/** The star with a pin on it: the Super Pins header, and the greyed row that points there. */
export const NeedsIcon = () => (
  <svg viewBox="0 0 16 16" {...UNSEEN}>
    <path d={GROUP_MARKS.needs} fill="currentColor" />
  </svg>
);

export function SuperPinIcon() {
  const cut = useId();
  return (
    <svg viewBox="0 0 16 16" {...UNSEEN}>
      <mask id={cut}>
        <rect width="16" height="16" fill="white" />
        <svg {...PIN_ON_STAR}><path d={SMALL_PIN} fill="black" stroke="black" strokeWidth="3" strokeLinejoin="round" /></svg>
      </mask>
      <path d={GROUP_MARKS.super} fill="currentColor" mask={`url(#${cut})`} />
      <svg {...PIN_ON_STAR}><path d={SMALL_PIN} fill="currentColor" /></svg>
    </svg>
  );
}

/** The tile on the two groups that sit above the projects. */
function GroupIcon({ group, titled }: { group: keyof typeof GROUP_MARKS; titled: boolean }) {
  const on = useContext(IconsOn);
  if (!on && titled) return null;
  return (
    <span className="threaded-mono threaded-super-mark">
      {group === "super" ? (
        <SuperPinIcon />
      ) : (
        <svg viewBox="0 0 16 16" {...UNSEEN}><path d={GROUP_MARKS[group]} fill="currentColor" fillRule="evenodd" /></svg>
      )}
    </span>
  );
}

export const Header = memo(function Header(props: {
  level: "top" | "section";
  group?: "super" | "needs";
  section?: Section;
  /** A folder of the reader's own: its icon, and whether its name shows even with section names off. */
  folder?: Folder;
  title: string;
  color?: string | null;
  projectId?: string;
  count: number;
  foldKey: string;
  folded: boolean;
  foldedByDefault: boolean;
  toggle: Toggle;
  packed?: string;
  /** A section-style row that is not one of the three sections: the line and the count, without a section icon. */
  ruled?: boolean;
}) {
  const { level, group, section, folder, title, projectId, count, foldKey, folded, foldedByDefault, toggle, packed, ruled } = props;
  const counts = useContext(CountsOn);
  const names = useContext(NamesOn);
  const smallCaps = useContext(SmallCapsOn);
  const superTitle = useContext(SuperTitleOn);
  const needsTitle = useContext(NeedsTitleOn);
  const groupTitled = group === "needs" ? needsTitle : superTitle;
  const iconOnly = group ? !groupTitled : Boolean(section) && !names && !folder?.titled;
  const element = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => (projectId && level === "top" && element.current ? fadePaint.register(projectFadeKey(projectId), element.current) : undefined), [projectId, level]);
  return (
    <button ref={element} type="button" className="threaded-header" data-level={level} data-group={group} data-folder={folder ? "" : undefined} data-threaded-project={projectId} aria-label={iconOnly ? title : undefined} aria-expanded={!folded} onClick={() => toggle(foldKey, foldedByDefault, folded)}>
      {projectId ? <ProjectIcon projectId={projectId} title={title} /> : null}
      {group ? <GroupIcon group={group} titled={groupTitled} /> : null}
      {section ? <span className="threaded-section-mark" data-name={iconOnly ? title : undefined}><SectionIcon section={section} folder={folder} /></span> : null}
      {iconOnly ? null : <span className="threaded-label">{smallCaps.includes(level === "top" ? "project" : "section") ? <SmallCaps text={title} /> : title}</span>}
      {/* A line from the title to the pill says the row folds, on project titles as on sections. */}
      {section || ruled || projectId ? <span className="threaded-rule" /> : null}
      {/* A project with everything in Settled shows no 0, like its hover card. */}
      <FoldPill foldKey={foldKey} count={(section || ruled || counts) && !(projectId && count === 0) ? count : undefined} folded={folded} packed={packed} />
    </button>
  );
});

/** A nested row's lines. It subscribes to its own paint, so a status change wakes only the rows it recolours. */
export const GuideLines = memo(function GuideLines({ itemKey, depth, rails, more, opens }: { itemKey: string; depth: number; rails?: string; more?: boolean; opens?: boolean }) {
  const paints = useContext(GuidePaintOf);
  const subscribe = useCallback((listener: () => void) => paints.subscribe(itemKey, listener), [paints, itemKey]);
  const latest = useSyncExternalStore(subscribe, () => paints.get(itemKey));
  // A path that stops working keeps its lit shape for the fade, so its colour can ease back to grey instead of
  // the lines switching to their resting paint at once.
  const [fading, setFading] = useState<Paint | null>(null);
  const before = useRef(latest);
  useLayoutEffect(() => {
    const was = before.current;
    before.current = latest;
    const wait = latest === QUIET && was !== QUIET ? phaseFadeMs() : 0;
    if (!wait) return setFading(null);
    setFading(was);
    const timer = setTimeout(() => setFading(null), wait);
    return () => clearTimeout(timer);
  }, [latest]);
  const paint = fading ?? latest;
  const live = paint !== QUIET;
  const element = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    // Only its own animation: the rest of the list is on the clock already.
    if (live && !fading) syncPhase(element.current);
  }, [live, fading]);
  return (
    <span ref={element} className="threaded-guides" data-live={live || undefined} data-fading={fading ? "" : undefined} data-path={onPath(paint) || undefined} style={{ background: guideBackground(depth, rails, more, paint, opens) }}>
      {/* The glow takes only the lit pieces, so a resting line that a working one passes never glows. */}
      {live ? <i className="threaded-guides-glow" style={{ background: guideBackground(depth, rails, more, paint, opens, true) }} /> : null}
    </span>
  );
});

export const sectionTitle = (section: Section, folder?: Folder) => (folder ? folder.name : isBuiltinSection(section) ? SECTION_TITLES[section] : "Folder");

// A row renders when it becomes the open one; its title has not changed, so it stays out of that render.
const Title = memo(ThreadTitle);

/** A project's title anywhere outside the list's own header, with the Project text settings. Weight and size stay the surface's own until they are set. */
export const ProjectName = memo(function ProjectName({ name }: { name: string }) {
  const { values } = useSettings();
  const { vars, attrs } = projectLook(values);
  return (
    <span className="threaded-project-name" style={vars as CSSProperties} {...attrs}>
      {attrs["data-project-case"] === "minis" ? <SmallCaps text={name} /> : name}
    </span>
  );
});

function RowTitle({ id, text }: { id: string; text: string }) {
  return useContext(SmallCapsOn).includes("thread") ? <SmallCaps text={text} /> : <Title threadId={id} />;
}

function JumpKey({ id }: { id: string }) {
  const shortcut = useSidebarThreadShortcut(id);
  return shortcut ? <span className="threaded-key" aria-label={shortcut.ariaKeyshortcuts}>{shortcut.label}</span> : null;
}

const MemoJumpKey = memo(JumpKey);

// The limit mark's shape in a quiet colour.
const PORT_STYLE = { color: "inherit", opacity: 0.6 } as const;
const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const limitLabel = (limit: ThreadLimit) => (limit.continueAt ? `↻ ${clock(limit.continueAt)}` : limit.resetsAt ? `⏸ ${clock(limit.resetsAt)}` : "⏸");
const limitNote = (limit: ThreadLimit) =>
  [limit.message, limit.continueAt ? `${limit.failed ? "Continue failed at" : "Continue at"} ${new Date(limit.continueAt).toLocaleString()}` : null, limit.retrying ? "bb will retry this turn" : null].filter(Boolean).join("\n");

export const Row = memo(function Row(props: {
  store: ListStore;
  id: string;
  depth: number;
  foldKey: string | null;
  folded: boolean;
  settled?: boolean;
  kids?: number;
  /** One of the first nine rows, the only ones bb gives a jump key. */
  jump: boolean;
  /** Full density: a second line with the branch and age. */
  full: boolean;
  toggle: Toggle;
  onNavigate: () => void;
  /** Drawn in a hover card: opens through this, with no jump key, row buttons or open-thread highlight. */
  openInCard?: (id: string) => void;
}) {
  const { store, id, depth, foldKey, folded, settled, kids, jump, full, toggle, onNavigate, openInCard } = props;
  const subscribe = useCallback((listener: () => void) => store.subscribeThread(id, listener), [store, id]);
  const thread = useSyncExternalStore(subscribe, () => store.getThread(id));
  // Read, not subscribed: `attachActivePaint` moves the highlight on a switch without rendering a row.
  const active = !openInCard && store.isActive(id);
  const limit = useSyncExternalStore(subscribe, () => store.getLimit(id));
  const ports = useSyncExternalStore(subscribe, () => store.getPorts(id));
  const element = useRef<HTMLDivElement>(null);
  const shown = thread !== undefined;
  useLayoutEffect(() => (shown && element.current ? fadePaint.register(threadFadeKey(id), element.current) : undefined), [id, shown]);
  if (!thread) return null;
  const status = statusWord(thread, Date.now());
  return (
      <div ref={element} className="threaded-row" data-threaded-id={id} data-active={active || undefined} data-unread={thread.isUnread || undefined} data-working={status.tone === "work" || undefined} data-asking={status.tone === "ask" || undefined} style={{ "--threaded-depth": depth } as CSSProperties}>
        <a
          className="threaded-link"
          href={thread.href}
          aria-current={active ? "page" : undefined}
          {...(openInCard ? null : { "data-sidebar-thread-shortcut-target": "", "data-sidebar-thread-id": id })}
          onClick={(event) => {
            if (!openInCard) return onNavigate();
            if (event.metaKey || event.ctrlKey || event.shiftKey) return;
            event.preventDefault();
            openInCard(id);
          }}
        >
          <ThreadStatus id={id} />
          <span className="threaded-text">
            <span className="threaded-label">
              <RowTitle id={id} text={thread.displayTitle} />
            </span>
            {full ? (
              <span className="threaded-sub">
                <span className="threaded-sub-text">
                  {thread.environment?.branchName ?? thread.environment?.name ? `${thread.environment?.branchName ?? thread.environment?.name} · ` : null}
                  <span data-threaded-at={activityAt(thread)}>{ageLabel(activityAt(thread), Date.now())}</span>
                </span>
                <RowMetadata thread={thread} />
              </span>
            ) : null}
          </span>
          {ports ? <span className="threaded-limit" style={PORT_STYLE} data-threaded-tip={ports.map((item) => `:${item.port} ${item.name}`).join("\n")}>:{ports[0]!.port}{ports.length > 1 ? ` +${ports.length - 1}` : ""}</span> : null}
          {limit ? <span className="threaded-limit" data-threaded-tip={limitNote(limit)}>{limitLabel(limit)}</span> : null}
          {thread.isPinned && thread.parentThreadId ? <PinMark /> : null}
          <FloatMark id={id} />
          {jump ? <MemoJumpKey id={id} /> : null}
          {status.word && !QUIET_WORDS.has(status.tone) ? <StatusLabel status={status} thread={thread} now={Date.now()} /> : null}
        </a>
        {openInCard ? null : <span className="threaded-actions">
          <button type="button" data-threaded-act="pin" data-threaded-for={id} data-threaded-tip={thread.isPinned ? "Unpin" : "Pin"} aria-label={thread.isPinned ? "Unpin" : "Pin"}>
            <svg viewBox="0 0 16 16" {...UNSEEN}><path d={SECTION_PATHS.pinned} fill={thread.isPinned ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
          <button type="button" data-threaded-act="settle" data-threaded-for={id} data-threaded-tip={settled ? "Unsettle" : "Settle"} aria-label={settled ? "Unsettle" : "Settle"}>
            <svg viewBox="0 0 16 16" {...UNSEEN}><path d={settled ? "M3 8h10" : SECTION_PATHS.settled} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
        </span>}
        {foldKey ? <FoldPill foldKey={foldKey} count={kids || undefined} folded={folded} name={kids ? `${kids} child threads` : undefined} toggle={toggle} /> : null}
      </div>
  );
});

/** The greyed place a super-pinned thread keeps in its project: a click goes to the Super Pins row. */
export const Stub = memo(function Stub(props: { store: ListStore; id: string; depth: number; reveal: (id: string) => void; onNavigate: () => void; live?: boolean }) {
  const { store, id, depth, reveal, onNavigate, live } = props;
  const subscribe = useCallback((listener: () => void) => store.subscribeThread(id, listener), [store, id]);
  const thread = useSyncExternalStore(subscribe, () => store.getThread(id));
  const navigate = useBbNavigate();
  if (!thread) return null;
  // A live stub is a row of Needs You, where the status is the point of the row.
  const now = Date.now();
  const status = live ? statusWord(thread, now) : null;
  const open = (event: MouseEvent) => {
    event.preventDefault();
    navigate.toThread(id);
    if (!live) reveal(id);
    onNavigate();
  };
  return (
    <button type="button" className="threaded-row threaded-stub" data-threaded-id={id} data-live={live || undefined} data-active={store.getActive() === id ? "true" : undefined} style={{ "--threaded-depth": depth, ...(live ? { opacity: 1 } : null) } as CSSProperties} data-threaded-tip={live ? "Needs you" : "In Super Pins"} data-asking={status?.tone === "ask" || undefined} data-working={statusWord(thread, 0).tone === "work" || undefined} onClick={open}>
      <ThreadStatus id={id} />
      <span className="threaded-label">
        <RowTitle id={id} text={thread.displayTitle} />
      </span>
      <FloatMark id={id} />
      {status ? <StatusLabel status={status} thread={thread} now={now} /> : <span className="threaded-stub-mark"><SuperPinIcon /></span>}
    </button>
  );
});
