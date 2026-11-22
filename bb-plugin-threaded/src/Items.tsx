import { createContext, memo, useCallback, useContext, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type MouseEvent } from "react";
import {
  ThreadTitle,
  experimental_ThreadRowMetadata as RowMetadata,
  experimental_ThreadStatusGlyph as StatusGlyph,
  useBbNavigate,
  useSidebarThreadRowStatus,
  useSidebarThreadShortcut,
  type PluginSidebarThread,
} from "@get-bb/plugin-sdk/app";
import { monogram } from "./icons";
import type { ThreadLimit } from "./shared";
import { fadePaint, projectFadeKey, threadFadeKey } from "./fade";
import { guideBackground, guidePaint, onPath, QUIET } from "./guides";
import { syncPhase } from "./phase";
import { SECTION_TITLES, ageLabel, statusWord, type Section, type Urgency } from "./layout";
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

const SECTION_PATHS: Record<Section, string> = {
  pinned: "M9.5 2.5l4 4-2.5 1-2 3-1 1-5-5 1-1 3-2zM5.5 10.5L2.5 13.5",
  working: "M8 2.5a5.5 5.5 0 1 1-5.5 5.5",
  active: "M1.5 8h3l2-5 3 10 2-5h3",
  settled: "M3 8.5l3.5 3.5L13 4.5",
};

function SectionIcon({ section }: { section: Section }) {
  return (
    <svg className="threaded-section-icon" viewBox="0 0 16 16" {...UNSEEN}>
      <path d={SECTION_PATHS[section]} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export const IconsOn = createContext(true);
export const NamesOn = createContext(true);
export const CountsOn = createContext(false);

export function ProjectIcon({ projectId, title }: { projectId: string; title: string }) {
  const on = useContext(IconsOn);
  const [missing, setMissing] = useState(false);
  if (!on) return null;
  if (missing) return <span className="threaded-mono">{monogram(title)}</span>;
  return <img className="threaded-icon" src={`/api/v1/plugins/threaded/http/project-icon?projectId=${encodeURIComponent(projectId)}`} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setMissing(true)} />;
}

export const Header = memo(function Header(props: {
  level: "top" | "section";
  section?: Section;
  title: string;
  color?: string | null;
  projectId?: string;
  count: number;
  foldKey: string;
  folded: boolean;
  foldedByDefault: boolean;
  toggle: Toggle;
}) {
  const { level, section, title, projectId, count, foldKey, folded, foldedByDefault, toggle } = props;
  const counts = useContext(CountsOn);
  const names = useContext(NamesOn);
  const iconOnly = Boolean(section) && !names;
  const element = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => (projectId && level === "top" && element.current ? fadePaint.register(projectFadeKey(projectId), element.current) : undefined), [projectId, level]);
  return (
    <button ref={element} type="button" className="threaded-header" data-level={level} data-threaded-project={projectId} aria-label={iconOnly ? title : undefined} aria-expanded={!folded} onClick={() => toggle(foldKey, foldedByDefault, folded)}>
      {projectId ? <ProjectIcon projectId={projectId} title={title} /> : null}
      {section ? <span className="threaded-section-mark" data-name={iconOnly ? title : undefined}><SectionIcon section={section} /></span> : null}
      {iconOnly ? null : <span className="threaded-label">{title}</span>}
      {section ? (
        <>
          <span className="threaded-rule" />
          <span className="threaded-pill">
            <span className="threaded-pill-count">{count}</span>
            <Chevron folded={folded} />
          </span>
        </>
      ) : (
        <>
          {counts ? <span className="threaded-count">{count}</span> : null}
          <span className="threaded-header-fold"><Chevron folded={folded} /></span>
        </>
      )}
    </button>
  );
});

/** A nested row's lines. It subscribes to its own paint, so a status change wakes only the rows it recolours. */
export const GuideLines = memo(function GuideLines({ itemKey, depth, rails, more, opens }: { itemKey: string; depth: number; rails?: string; more?: boolean; opens?: boolean }) {
  const subscribe = useCallback((listener: () => void) => guidePaint.subscribe(itemKey, listener), [itemKey]);
  const paint = useSyncExternalStore(subscribe, () => guidePaint.get(itemKey));
  const live = paint !== QUIET;
  const element = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (live) syncPhase(element.current?.closest(".threaded-list"));
  }, [live]);
  return <span ref={element} className="threaded-guides" data-live={live || undefined} data-path={onPath(paint) || undefined} style={{ background: guideBackground(depth, rails, more, paint, opens) }} />;
});

export const sectionTitle = (section: Section) => SECTION_TITLES[section];

// A row renders when it becomes the open one; its title and glyph have not changed, so they stay out of that render.
const Title = memo(ThreadTitle);
const Glyph = memo(StatusGlyph);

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
  urgent: Urgency;
  settled?: boolean;
  kids?: number;
  kidProviders?: string;
  /** One of the first nine rows, the only ones bb gives a jump key. */
  jump: boolean;
  /** Full density: a second line with the branch and age. */
  full: boolean;
  toggle: Toggle;
  onNavigate: () => void;
}) {
  const { store, id, depth, foldKey, folded, urgent, settled, kids, kidProviders, jump, full, toggle, onNavigate } = props;
  const subscribe = useCallback((listener: () => void) => store.subscribeThread(id, listener), [store, id]);
  const thread = useSyncExternalStore(subscribe, () => store.getThread(id));
  // Read, not subscribed: `attachActivePaint` moves the highlight on a switch without rendering a row.
  const active = store.isActive(id);
  const limit = useSyncExternalStore(subscribe, () => store.getLimit(id));
  const ports = useSyncExternalStore(subscribe, () => store.getPorts(id));
  const rowStatus = useSidebarThreadRowStatus(id);
  const element = useRef<HTMLDivElement>(null);
  const shown = thread !== undefined;
  useLayoutEffect(() => (shown && element.current ? fadePaint.register(threadFadeKey(id), element.current) : undefined), [id, shown]);
  if (!thread) return null;
  const status = statusWord(thread, Date.now());
  return (
      <div ref={element} className="threaded-row" data-threaded-id={id} data-active={active || undefined} data-unread={thread.isUnread || undefined} data-working={status.tone === "work" || undefined} style={{ "--threaded-depth": depth } as CSSProperties}>
        <a
          className="threaded-link"
          href={thread.href}
          aria-current={active ? "page" : undefined}
          data-sidebar-thread-shortcut-target=""
          data-sidebar-thread-id={id}
          onClick={onNavigate}
        >
          <span className="threaded-glyph">
            <Glyph indicator={thread.indicator} rowStatus={rowStatus} size="compact" />
          </span>
          <span className="threaded-text">
            <span className="threaded-label">
              <Title threadId={id} />
            </span>
            {full ? (
              <span className="threaded-sub">
                <span className="threaded-sub-text">{[thread.environment?.branchName ?? thread.environment?.name, ageLabel(thread.updatedAt, Date.now())].filter(Boolean).join(" · ")}</span>
                <RowMetadata thread={thread} />
              </span>
            ) : null}
          </span>
          {ports ? <span className="threaded-limit" style={PORT_STYLE} title={ports.map((item) => `:${item.port} ${item.name}`).join("\n")}>:{ports[0]!.port}{ports.length > 1 ? ` +${ports.length - 1}` : ""}</span> : null}
          {limit ? <span className="threaded-limit" title={limitNote(limit)}>{limitLabel(limit)}</span> : null}
          {jump ? <MemoJumpKey id={id} /> : null}
          {status.word ? <span className="threaded-status" data-tone={status.tone}>{status.word}</span> : null}
        </a>
        <span className="threaded-actions">
          <button type="button" data-threaded-act="pin" data-threaded-for={id} title={thread.isPinned ? "Unpin" : "Pin"} aria-label={thread.isPinned ? "Unpin" : "Pin"}>
            <svg viewBox="0 0 16 16" {...UNSEEN}><path d={SECTION_PATHS.pinned} fill={thread.isPinned ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
          <button type="button" data-threaded-act="settle" data-threaded-for={id} title={settled ? "Unsettle" : "Settle"} aria-label={settled ? "Unsettle" : "Settle"}>
            <svg viewBox="0 0 16 16" {...UNSEEN}><path d={settled ? "M3 8h10" : SECTION_PATHS.settled} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
        </span>
        {foldKey && kids ? (
          <button
            type="button"
            className="threaded-pill"
            data-urgent={urgent ?? undefined}
            aria-expanded={!folded}
            aria-label={`${folded ? "Show" : "Fold"} ${kids} child threads${urgent === "pending" ? ", one needs you" : urgent === "working" ? ", some working" : ""}`}
            onClick={() => toggle(foldKey, true, folded)}
          >
            {kidProviders ? <span className="threaded-pill-ring" /> : null}
            <span className="threaded-pill-count">{kids}</span>
            <Chevron folded={folded} />
          </button>
        ) : null}
        {foldKey && !kids ? (
          <button type="button" className="threaded-fold" aria-expanded={!folded} aria-label={folded ? "Show child threads" : "Fold child threads"} onClick={() => toggle(foldKey, true, folded)}>
            <Chevron folded={folded} />
          </button>
        ) : null}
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
  const open = (event: MouseEvent) => {
    event.preventDefault();
    navigate.toThread(id);
    if (!live) reveal(id);
    onNavigate();
  };
  return (
    <button type="button" className="threaded-row threaded-stub" data-threaded-id={id} style={{ "--threaded-depth": depth, ...(live ? { opacity: 1 } : null) } as CSSProperties} title={live ? "Needs you" : "In Super Pins"} data-working={statusWord(thread, 0).tone === "work" || undefined} onClick={open}>
      <span className="threaded-glyph">
        <Glyph indicator={thread.indicator} size="compact" />
      </span>
      <span className="threaded-label">
        <Title threadId={id} />
      </span>
    </button>
  );
});
