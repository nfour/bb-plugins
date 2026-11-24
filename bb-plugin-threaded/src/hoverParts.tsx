// The small pieces a hover card is drawn from. Status icons come from `Spinner.tsx`, so they match the list.
import { ThreadStatus } from "./Spinner";
import { Fragment, useCallback, useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { experimental_Icon as Icon, experimental_ProviderIcon as ProviderIcon, experimental_ProviderModelPicker as ModelPicker, experimental_ThreadRowMetadata as RowMetadata, type PluginSidebarThread, useSdk, useSettings } from "@get-bb/plugin-sdk/app";
import type { PluginSidebarProject } from "@get-bb/plugin-sdk/app";
import { FoldPill, IconsOn, ProjectIcon, ProjectName } from "./Items";
import { textLook } from "./typography";
import { agentName, ancestorsOf, childrenOf, shortCount } from "./hoverInfo";
import { store, useThread, useWorkingFacts } from "./threads";
import { ageLabel, statusWord } from "./layout";
import { readBoolean, readChoice, readNumber, type ActiveSort, type ThreadDetails, type WorkPullRequest } from "./shared";
import { checksWord, prStateWord, reviewWord } from "./hoverWork";

type Thread = PluginSidebarThread;

export const words = (text: string) => text.split(/[-_ ]+/).filter(Boolean).map((word) => word[0]!.toUpperCase() + word.slice(1)).join(" ");
export const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
export const ago = (at: number | undefined, now: number) => (at === undefined ? null : ageLabel(at, now) === "now" ? "just now" : `${ageLabel(at, now)} ago`);

export function Act({ icon, label, title, on, disabled, onClick }: { icon: string | ReactNode; label?: string; title: string; on?: boolean; disabled?: boolean; onClick: (event: MouseEvent<HTMLButtonElement>) => void }) {
  return (
    <button type="button" className="threaded-hover-act" data-threaded-tip={title} data-on={on || undefined} disabled={disabled} aria-label={title} onClick={onClick}>
      {typeof icon === "string" ? <Icon name={icon} aria-hidden /> : icon}
      {label ? <span className="threaded-hover-act-label">{label}</span> : null}
    </button>
  );
}

/** One condensed fact: an icon, its value, and what it is in the tooltip. */
export function Chip({ icon, title, keep, children }: { icon?: string; title: string; keep?: boolean; children: ReactNode }) {
  if (children === null || children === undefined || children === "") return null;
  return (
    <span className="threaded-hover-chip" data-keep={keep || undefined} data-threaded-tip={title}>
      {icon ? <Icon name={icon} aria-hidden /> : null}
      <span>{children}</span>
    </span>
  );
}

const RING_RADIUS = 6.5;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

/** The Composer's context circle, which the SDK does not export. */
export function ContextRing({ share }: { share: number }) {
  return (
    <svg className="threaded-hover-ring" viewBox="0 0 16 16" aria-hidden>
      <circle cx="8" cy="8" r={RING_RADIUS} fill="none" strokeWidth="3" />
      {share > 0 ? <circle cx="8" cy="8" r={RING_RADIUS} fill="none" strokeWidth="3" strokeLinecap="round" strokeDasharray={RING_LENGTH} strokeDashoffset={RING_LENGTH * (1 - share)} /> : null}
    </svg>
  );
}

/** The Composer's own provider, model and effort chip, read only. */
export function AgentChip({ thread, info }: { thread: Thread; info: ThreadDetails | undefined }) {
  const environmentId = thread.environment?.id;
  if (info?.model) {
    return (
      <span className="threaded-hover-agent" data-threaded-tip={info.model}>
        <ModelPicker
          disabled
          allowProviderChange={false}
          value={{ providerId: thread.providerId, model: info.model, reasoningLevel: info.effort ?? "medium" }}
          onChange={() => undefined}
          routing={environmentId ? { kind: "environment", environmentId } : undefined}
        />
      </span>
    );
  }
  return (
    <span className="threaded-hover-chip" data-threaded-tip="Agent">
      <ProviderIcon providerKind="agent" provider={{ id: thread.providerId }} />
      <span>{info ? agentName(thread.providerId) : LOADING}</span>
    </span>
  );
}

/** project — parents — thread, each opening its thread. Reads them all by id, so it stays current wherever it is reused. `children` replaces the last crumb, for renaming it. */
export function CrumbRow({ project, threadId, maxParents, go, phase, icons, children, end }: { end?: ReactNode; project: PluginSidebarProject | undefined; threadId: string; maxParents: number; go: (id: string) => void; phase: boolean; icons: boolean; children?: ReactNode }) {
  const thread = useThread(threadId);
  const { lit, projects } = useWorkingFacts();
  if (!thread) return null;
  const parents = ancestorsOf((other) => store.getThread(other), thread, maxParents);
  return (
    <div className="threaded-hover-crumbs" data-phase={phase ? "" : undefined} data-line-live={childrenOf(store.threads(), threadId).some((child) => lit.has(child.id)) || undefined} data-edge-live={projects.has(thread.projectId) || undefined}>
      {project ? (
        <span className="threaded-hover-project" data-live={projects.has(thread.projectId) || undefined} data-threaded-tip={`Project ${project.name}`}>
          <IconsOn.Provider value={icons}>
            <ProjectIcon projectId={project.id} title={project.name} />
          </IconsOn.Provider>
          <ProjectName name={project.name} />
          <i data-lit={lit.has((parents[0] ?? thread).id) || undefined} aria-label="contains">—</i>
        </span>
      ) : null}
      {parents.map((parent, index) => (
        <span key={parent.id} className="threaded-hover-parent">
          <Crumb id={parent.id} go={go} />
          <i data-lit={lit.has((parents[index + 1] ?? thread).id) || undefined} aria-label="contains">—</i>
        </span>
      ))}
      {children ?? <Crumb id={thread.id} go={go} current />}
      {end}
    </div>
  );
}

/** A title in the crumbs opens its thread, the card's own included. */
export function Crumb({ id, go, current }: { id: string; go: (id: string) => void; current?: boolean }) {
  const thread = useThread(id);
  const { lit } = useWorkingFacts();
  if (!thread) return null;
  return (
    <button type="button" className="threaded-hover-crumb" data-current={current ? "" : undefined} data-lit={lit.has(id) || undefined} data-threaded-tip={thread.displayTitle} onClick={() => go(id)}>
      <ThreadStatus id={id} />
      <span className="threaded-hover-crumb-title">{thread.displayTitle}</span>
    </button>
  );
}

/** A thread's current title, or `fallback` once the thread is gone. */
export function LiveTitle({ id, fallback }: { id: string; fallback: string }) {
  return <>{useThread(id)?.displayTitle || fallback}</>;
}

/** The card's own title, editable. Enter or leaving the box saves, Escape keeps the old title; a failed save stays open. */
export function TitleEdit({ thread, onDone }: { thread: Thread; onDone: () => void }) {
  const sdk = useSdk();
  const [draft, setDraft] = useState(thread.displayTitle);
  const [state, setState] = useState<"edit" | "saving" | "failed">("edit");
  const input = useRef<HTMLInputElement>(null);
  const closing = useRef(false);
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);
  const finish = (save: boolean) => {
    if (closing.current) return;
    closing.current = true;
    const title = draft.trim();
    if (!save || !title || title === thread.displayTitle) return onDone();
    setState("saving");
    sdk.threads.update({ threadId: thread.id, title }).then(onDone, () => {
      closing.current = false;
      setState("failed");
      input.current?.focus();
    });
  };
  return (
    <span className="threaded-hover-crumb threaded-hover-title-edit" data-current="" data-failed={state === "failed" || undefined}>
      <ThreadStatus id={thread.id} />
      <input
        ref={input}
        value={draft}
        readOnly={state === "saving"}
        maxLength={200}
        aria-label={`Rename ${thread.displayTitle}`}
        data-threaded-tip={state === "failed" ? "Could not rename this thread" : undefined}
        onChange={(event) => {
          setDraft(event.currentTarget.value);
          if (state === "failed") setState("edit");
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            finish(true);
          } else if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            finish(false);
          }
        }}
        onBlur={() => (state === "failed" ? onDone() : finish(true))}
      />
    </span>
  );
}

/** Holds a value's line while it loads, so the card does not change height under the pointer. */
export const LOADING = "…";
/** BB's own pull request badge, opening the rows under it the way a row's pill opens its children. */
export function PrWidget({ thread, prs, open, toggle }: { thread: Thread; prs: readonly WorkPullRequest[]; open: boolean; toggle: () => void }) {
  if (prs.length === 0) return null;
  const own = prs.some((pr) => pr.environmentId === thread.environment?.id);
  return (
    <span
      className="threaded-hover-pr"
      data-open={open || undefined}
      onClickCapture={(event) => {
        event.preventDefault();
        event.stopPropagation();
        toggle();
      }}
    >
      {own ? <RowMetadata thread={thread} /> : null}
      {!own || prs.length > 1 ? <span className="threaded-hover-pr-count">{own ? `+${prs.length - 1}` : `${prs.length} PR${prs.length === 1 ? "" : "s"}`}</span> : null}
      <button type="button" aria-expanded={open} aria-label={open ? "Hide pull requests" : "Show pull requests"} data-threaded-tip={open ? "Hide pull requests" : "Show pull requests"}>
        <Icon name="ChevronDown" aria-hidden />
      </button>
    </span>
  );
}

export function PrRow({ pr, open }: { pr: WorkPullRequest; open: (url: string) => void }) {
  const checks = checksWord(pr);
  const review = reviewWord(pr.review);
  return (
    <button type="button" className="threaded-hover-prrow" data-threaded-tip={`#${pr.number} ${pr.title}`} onClick={() => open(pr.url)}>
      <i data-state={pr.state} />
      <span className="threaded-hover-prnum">#{pr.number}</span>
      <span className="threaded-hover-prtitle">{pr.title}</span>
      {pr.files > 0 ? (
        <span className="threaded-hover-diff" data-threaded-tip={`${pr.files} file${pr.files === 1 ? "" : "s"} against its base`}>
          <b>+{shortCount(pr.insertions)}</b> <u>−{shortCount(pr.deletions)}</u>
        </span>
      ) : null}
      {checks ? <span className="threaded-hover-prcheck" data-checks={pr.checks} data-threaded-tip="Checks">{checks}</span> : null}
      {review ? <span className="threaded-hover-prmeta" data-threaded-tip="Review">{review}</span> : null}
      <span className="threaded-hover-prmeta" data-state={pr.state}>{prStateWord(pr.state)}</span>
    </button>
  );
}

const NOTHING_TO_DO = () => {};

/**
 * The Children section of a thread's card and a project's card, drawn with the list's own section rows and thread rows.
 * `orderKey` is where a manual order is saved. Folds here stay in this card, so they never move the sidebar: the whole
 * section starts as `startsOpen` says, the three sections from their default, and a thread with children closed.
 */
/** A card title row's pill: what is under it, with the chevron that opens the card's list. Greyed with nothing under it. */
export function ListPill({ foldKey, count, open, onToggle, name, empty = count === 0 }: { foldKey: string; count: number; open: boolean; onToggle: () => void; name: string; empty?: boolean }) {
  if (empty) {
    return (
      <span className="threaded-card-pill" data-empty="" data-threaded-tip={`No ${name}`}>
        <FoldPill foldKey={foldKey} folded />
      </span>
    );
  }
  return (
    <span className="threaded-card-pill">
      <FoldPill foldKey={foldKey} count={count || undefined} folded={!open} name={name} toggle={onToggle} />
    </span>
  );
}
