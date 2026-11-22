// The small pieces a hover card is drawn from. No state of their own beyond a tooltip or a fold.
import type { MouseEvent, ReactNode } from "react";
import { experimental_Icon as Icon, experimental_ProviderIcon as ProviderIcon, experimental_ProviderModelPicker as ModelPicker, experimental_ThreadRowMetadata as RowMetadata, experimental_ThreadStatusGlyph as StatusGlyph, useSidebarThreadRowStatus, type PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { agentName, shortCount } from "./hoverInfo";
import { ageLabel, statusWord } from "./layout";
import type { ThreadDetails, WorkPullRequest } from "./shared";
import { checksWord, prStateWord, reviewWord } from "./hoverWork";

type Thread = PluginSidebarThread;

export const words = (text: string) => text.split(/[-_ ]+/).filter(Boolean).map((word) => word[0]!.toUpperCase() + word.slice(1)).join(" ");
export const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
export const ago = (at: number | undefined, now: number) => (at === undefined ? null : ageLabel(at, now) === "now" ? "just now" : `${ageLabel(at, now)} ago`);

export function Act({ icon, label, title, on, disabled, onClick }: { icon: string; label?: string; title: string; on?: boolean; disabled?: boolean; onClick: (event: MouseEvent<HTMLButtonElement>) => void }) {
  return (
    <button type="button" className="threaded-hover-act" title={title} data-on={on || undefined} disabled={disabled} aria-label={label ? undefined : title} onClick={onClick}>
      <Icon name={icon} aria-hidden />
      {label ? <span>{label}</span> : null}
    </button>
  );
}

/** One condensed fact: an icon, its value, and what it is in the tooltip. */
export function Chip({ icon, title, keep, children }: { icon?: string; title: string; keep?: boolean; children: ReactNode }) {
  if (children === null || children === undefined || children === "") return null;
  return (
    <span className="threaded-hover-chip" data-keep={keep || undefined} title={title}>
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
      <span className="threaded-hover-agent" title={info.model}>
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
    <span className="threaded-hover-chip" title="Agent">
      <ProviderIcon providerKind="agent" provider={{ id: thread.providerId }} />
      <span>{info ? agentName(thread.providerId) : LOADING}</span>
    </span>
  );
}

function CrumbGlyph({ thread }: { thread: Thread }) {
  const rowStatus = useSidebarThreadRowStatus(thread.id);
  return (
    <span className="threaded-glyph">
      <StatusGlyph indicator={thread.indicator} rowStatus={rowStatus} size="compact" />
    </span>
  );
}

/** A title in the crumbs opens its thread, the card's own included. */
export function Crumb({ thread, lit, go, current }: { thread: Thread; lit: boolean; go: (id: string) => void; current?: boolean }) {
  return (
    <button type="button" className="threaded-hover-crumb" data-current={current ? "" : undefined} data-lit={lit || undefined} title={`${thread.displayTitle}\nOpen thread`} onClick={() => go(thread.id)}>
      <CrumbGlyph thread={thread} />
      <span className="threaded-hover-crumb-title">{thread.displayTitle}</span>
    </button>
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
      <button type="button" aria-expanded={open} aria-label={open ? "Hide pull requests" : "Show pull requests"} title={open ? "Hide pull requests" : "Show pull requests"}>
        <Icon name="ChevronDown" aria-hidden />
      </button>
    </span>
  );
}

export function PrRow({ pr, open }: { pr: WorkPullRequest; open: (url: string) => void }) {
  const checks = checksWord(pr);
  const review = reviewWord(pr.review);
  return (
    <button type="button" className="threaded-hover-prrow" title={`#${pr.number} ${pr.title}`} onClick={() => open(pr.url)}>
      <i data-state={pr.state} />
      <span className="threaded-hover-prnum">#{pr.number}</span>
      <span className="threaded-hover-prtitle">{pr.title}</span>
      {pr.files > 0 ? (
        <span className="threaded-hover-diff" title={`${pr.files} file${pr.files === 1 ? "" : "s"} against its base`}>
          <b>+{shortCount(pr.insertions)}</b> <u>−{shortCount(pr.deletions)}</u>
        </span>
      ) : null}
      {checks ? <span className="threaded-hover-prcheck" data-checks={pr.checks} title="Checks">{checks}</span> : null}
      {review ? <span className="threaded-hover-prmeta" title="Review">{review}</span> : null}
      <span className="threaded-hover-prmeta" data-state={pr.state}>{prStateWord(pr.state)}</span>
    </button>
  );
}

export function FamilyRow({ thread, now, go, apart }: { thread: Thread; now: number; go: (id: string) => void; apart: boolean }) {
  const status = statusWord(thread, now);
  return (
    <button type="button" className="threaded-hover-family" onClick={() => go(thread.id)}>
      <span className="threaded-hover-dot" data-tone={status.tone} />
      <span className="threaded-hover-family-title">{thread.displayTitle}</span>
      <span className="threaded-hover-family-status">{apart ? `In Settled · ${status.word}` : status.word}</span>
    </button>
  );
}
