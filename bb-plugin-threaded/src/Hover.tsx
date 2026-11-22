// The hover card. One listener on the list; a timer only while the pointer is deciding between a row and the card.
// It renders nothing until it is open, then holds the thread's details and actions and stays while the pointer is on it.
import { useContext, useEffect, useLayoutEffect, useReducer, useRef, useState, useSyncExternalStore, type Context, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  experimental_Icon as Icon,
  experimental_ProviderIcon as ProviderIcon,
  experimental_ProviderModelPicker as ModelPicker,
  experimental_ThreadRowMetadata as RowMetadata,
  experimental_ThreadStatusGlyph as StatusGlyph,
  useBbNavigate,
  useRealtime,
  useRpc,
  useSidebarThreadRowStatus,
  useSettings,
  type PluginSidebarProject,
  type PluginSidebarThread,
} from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { agentName, aimsAtCard, ancestorsOf, cardLeft, cardTop, childrenOf, contextLabel, contextShare, messageHref, modelName, refreshStamp, shortCount, shortPath, workingPath } from "./hoverInfo";
import { ageLabel, standsAlone, statusWord, titleColors, sectionOf } from "./layout";
import { CLEAN_CHANNEL, FULL_EXTRA, MAX_WORK_ENVIRONMENTS, readBoolean, readChoice, readNumber, type BooleanKey, type CleanNotice, type ThreadDetails, type ThreadMessage, type ThreadWork, type WorkPullRequest } from "./shared";
import { checksWord, familyEnvironments, prStateWord, reviewWord } from "./hoverWork";
import { IconsOn, ProjectIcon } from "./Items";
import { addPin, clearPinLayer, getPins, isPinnedKey, MiniComposer, PinBar, PinButton, pinLayer, pinStyle, raisePin, removePin, setPinWriter, subscribePins, syncPins, type Pinned } from "./PinnedCard";
import { MessageTipHost } from "./MessageTip";
import { ProjectCard } from "./ProjectCard";
import { isWorking, type Store, restsSettled } from "./store";
import { syncPhase } from "./phase";

const WIDTH = 300;
const MARGIN = 8;
/** How long a move heading for the open card holds it before the row under the pointer takes over. */
const SWITCH_DELAY = 130;
/** Long enough to cross from a row to the card. */
const CLOSE_DELAY = 160;
/** How long a menu gets to appear before the card stops waiting for it. */
const MENU_WAIT = 400;

type Open = { id: string; edge: number; rowTop: number };

const HOVER_TARGET = "[data-threaded-id], .threaded-header[data-threaded-project]";
const PROJECT_KEY = "project:";
const HOVER_ONLY = ".threaded-hover:not([data-pinned])";
/** What the card is for: a thread's id, or a project's with a prefix no thread id has. */
const hoverKey = (element: Element | null | undefined) => {
  const thread = element?.getAttribute("data-threaded-id");
  if (thread) return thread;
  const project = element?.getAttribute("data-threaded-project");
  return project ? PROJECT_KEY + project : null;
};

/** The one place the card's height is read. Written as a variable, so moving it renders nothing. */
function placeCard(node: HTMLElement, rowTop: number) {
  node.style.setProperty("--threaded-hover-y", `${cardTop(rowTop, node.offsetHeight, innerHeight)}px`);
}
let open: Open | null = null;
const listeners = new Set<() => void>();
const set = (next: Open | null) => {
  if (next === open) return;
  open = next;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

let closeCard = () => set(null);
let enterCard = () => {};
let leaveCard = () => {};
let holdForMenu = (_x: number, _y: number) => {};
let menuHeld = false;

/** Follows the pointer over the list's rows; `delay` is read each time, so a setting change needs no reattach. */
export function attachHover(list: HTMLElement, delay: () => number | null, projectsOn: () => boolean = () => true) {
  const targetOf = (element: Element | null | undefined) => {
    const found = element?.closest?.(HOVER_TARGET) ?? null;
    return found && !found.hasAttribute("data-threaded-id") && !projectsOn() ? null : found;
  };
  let timer = 0;
  let waiting: "show" | "close" | null = null;
  let over: Element | null = null;
  let onCard = false;
  let last: { x: number; y: number } | null = null;
  let pointer: { x: number; y: number } | null = null;
  let frame = 0;
  let endHold = () => {};
  const clear = () => {
    if (timer) clearTimeout(timer);
    timer = 0;
    waiting = null;
  };
  const close = () => {
    endHold();
    clear();
    over = null;
    onCard = false;
    last = null;
    set(null);
  };
  const closeSoon = () => {
    if (menuHeld) return;
    clear();
    waiting = "close";
    timer = window.setTimeout(close, CLOSE_DELAY);
  };
  // The sidebar's outer edge, one pixel past the list.
  const edgeOf = () => (list.closest("[data-collapsible]") ?? list).getBoundingClientRect().right;
  /** Opens on whichever row the pointer is on by now. */
  const show = () => {
    clear();
    // A list update can replace the row while the pointer rests on it.
    if (over && !over.isConnected && pointer) over = targetOf(document.elementFromPoint(pointer.x, pointer.y));
    const row = over;
    const id = hoverKey(row);
    if (!row || !id || !row.isConnected || open?.id === id) return;
    // Already on screen as a kept card.
    if (isPinnedKey(id)) return set(null);
    set({ id, edge: edgeOf(), rowTop: row.getBoundingClientRect().top });
  };
  const showSoon = (wait: number) => {
    clear();
    waiting = "show";
    timer = window.setTimeout(show, wait);
  };
  const onOver = (event: PointerEvent) => {
    if (event.pointerType === "touch" || "dragging" in list.dataset || onCard || menuHeld) return;
    const from = last;
    const to = { x: event.clientX, y: event.clientY };
    const still = pointer?.x === to.x && pointer.y === to.y;
    last = to;
    pointer = to;
    const row = targetOf(event.target as Element);
    if (row === over) {
      if (open && waiting === "close") clear();
      return;
    }
    // A header sliding under a still pointer is not the pointer leaving its row.
    if (!row && open && still) return;
    over = row;
    const wait = delay();
    if (!row || wait === null) {
      if (open) closeSoon();
      else clear();
      return;
    }
    if (!open) return showSoon(wait);
    if (hoverKey(row) === open.id) return clear();
    const card = document.querySelector(HOVER_ONLY)?.getBoundingClientRect();
    if (from && card && aimsAtCard(from, to, card)) {
      // Not restarted by the next row, so a long move still switches.
      if (waiting !== "show") showSoon(SWITCH_DELAY);
      return;
    }
    show();
  };
  const onLeave = () => {
    over = null;
    // React reports entering the card before the browser reports leaving the list.
    if (onCard) return;
    if (open) closeSoon();
    else clear();
  };
  const onMove = (event: PointerEvent) => {
    pointer = { x: event.clientX, y: event.clientY };
  };
  // Rows move under a still pointer: the card glides to the row now there, without a render when it is the same one.
  const follow = () => {
    frame = 0;
    if (!open || !pointer || onCard || menuHeld) return;
    const row = targetOf(document.elementFromPoint(pointer.x, pointer.y));
    const id = hoverKey(row);
    if (!row || !id || !list.contains(row) || isPinnedKey(id)) return;
    over = row;
    if (waiting === "show") clear();
    const rowTop = row.getBoundingClientRect().top;
    if (id !== open.id) return set({ id, edge: edgeOf(), rowTop });
    open.rowTop = rowTop;
    const node = document.querySelector<HTMLElement>(HOVER_ONLY);
    if (node) placeCard(node, rowTop);
  };
  const onScroll = () => {
    if (open && !onCard && !frame) frame = requestAnimationFrame(follow);
  };
  closeCard = close;
  enterCard = () => {
    onCard = true;
    clear();
  };
  leaveCard = () => {
    // A colour picker's popup is outside the card; losing focus calls this again.
    if (document.activeElement?.matches?.(".threaded-hover input[type=color], .threaded-hover textarea")) return;
    onCard = false;
    over = null;
    closeSoon();
  };
  // The card stays while its menu is open, watching the page only for that long; then the pointer decides.
  holdForMenu = (x, y) => {
    endHold();
    clear();
    menuHeld = true;
    let at = { x, y };
    let seen = false;
    const onPointer = (event: PointerEvent) => {
      at = { x: event.clientX, y: event.clientY };
    };
    const finish = () => {
      endHold();
      const card = document.querySelector(HOVER_ONLY)?.getBoundingClientRect();
      onCard = !!card && at.x >= card.left && at.x <= card.right && at.y >= card.top && at.y <= card.bottom;
      if (open && !onCard) closeSoon();
    };
    const giveUp = window.setTimeout(finish, MENU_WAIT);
    const watcher = new MutationObserver(() => {
      if (document.querySelector('[role="menu"]')) {
        seen = true;
        clearTimeout(giveUp);
      } else if (seen) finish();
    });
    watcher.observe(document.body, { childList: true });
    document.addEventListener("pointermove", onPointer, { passive: true, capture: true });
    endHold = () => {
      endHold = () => {};
      menuHeld = false;
      clearTimeout(giveUp);
      watcher.disconnect();
      document.removeEventListener("pointermove", onPointer, { capture: true });
    };
  };
  list.addEventListener("pointerover", onOver);
  list.addEventListener("pointerleave", onLeave);
  list.addEventListener("pointerdown", close);
  list.addEventListener("pointermove", onMove, { passive: true });
  // Capture, because a capped section scrolls in its own box.
  list.addEventListener("scroll", onScroll, { passive: true, capture: true });
  return () => {
    close();
    closeCard = () => set(null);
    enterCard = leaveCard = () => {};
    holdForMenu = () => {};
    list.removeEventListener("pointerover", onOver);
    list.removeEventListener("pointerleave", onLeave);
    list.removeEventListener("pointerdown", close);
    list.removeEventListener("pointermove", onMove);
    list.removeEventListener("scroll", onScroll, { capture: true });
    if (frame) cancelAnimationFrame(frame);
  };
}

const NOTE_MS = 6000;
const NOTE_STYLE = { left: MARGIN, bottom: MARGIN, width: WIDTH } as const;

/** What a settle closed. Its one timer exists only while the note is up. */
export function CleanNoteHost({ title }: { title: (id: string) => string | undefined }) {
  const [notice, setNotice] = useState<CleanNotice | null>(null);
  useRealtime(CLEAN_CHANNEL, (payload) => setNotice(payload as CleanNotice));
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTE_MS);
    return () => clearTimeout(timer);
  }, [notice]);
  if (!notice) return null;
  return createPortal(
    <div className="threaded-card" role="status" style={NOTE_STYLE}>
      <b>{title(notice.id) ?? "Settled"}</b>
      {notice.note}
    </div>,
    document.body,
  );
}

type Rpc = ReturnType<typeof useRpc<typeof rpcContract>>;
type Thread = PluginSidebarThread;

const MAX_CHILDREN = 5;
const COPIED_MS = 1200;

/** Pin, Super Pin and Settle, shared by the row buttons and the card. Each shows now and saves after. */
export function rowActions(store: Store<Thread>, rpc: Rpc) {
  const reload = () => rpc.call("state", {}).then(store.load, () => undefined);
  return {
    settle(id: string) {
      const saved = store.getSaved().settled;
      const current = store.getThread(id);
      const on = !(current ? restsSettled(current, saved) : saved[id] !== undefined);
      store.apply({ kind: "settle", id, at: on ? Date.now() : null });
      rpc.call("settle", { id, on }).catch(reload);
    },
    pin(id: string) {
      const thread = store.getThread(id);
      if (thread) void rpc.call("move", { effects: [{ do: "pin", id, on: !thread.isPinned }] }).catch(() => undefined);
    },
    superPin(id: string) {
      const current = store.getSaved().superPins;
      const on = !current.includes(id);
      store.apply({ kind: "super", ids: on ? [...current, id] : current.filter((other) => other !== id) });
      rpc.call("super_pin", { id, on }).catch(reload);
    },
  };
}

const rowOf = (id: string) => document.querySelector(`.threaded-list [data-threaded-id="${CSS.escape(id)}"]`);

/** bb's whole thread menu, by right clicking the thread's row for the reader. */
function openFullMenu(id: string, x: number, y: number) {
  const row = rowOf(id);
  if (!row) return;
  holdForMenu(x, y);
  row.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2, clientX: x, clientY: y }));
}

const words = (text: string) => text.split(/[-_ ]+/).filter(Boolean).map((word) => word[0]!.toUpperCase() + word.slice(1)).join(" ");
const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const ago = (at: number | undefined, now: number) => (at === undefined ? null : ageLabel(at, now) === "now" ? "just now" : `${ageLabel(at, now)} ago`);

function Act({ icon, label, title, on, disabled, onClick }: { icon: string; label?: string; title: string; on?: boolean; disabled?: boolean; onClick: (event: MouseEvent<HTMLButtonElement>) => void }) {
  return (
    <button type="button" className="threaded-hover-act" title={title} data-on={on || undefined} disabled={disabled} aria-label={label ? undefined : title} onClick={onClick}>
      <Icon name={icon} aria-hidden />
      {label ? <span>{label}</span> : null}
    </button>
  );
}

/** One condensed fact: an icon, its value, and what it is in the tooltip. */
function Chip({ icon, title, keep, children }: { icon?: string; title: string; keep?: boolean; children: ReactNode }) {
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
function ContextRing({ share }: { share: number }) {
  return (
    <svg className="threaded-hover-ring" viewBox="0 0 16 16" aria-hidden>
      <circle cx="8" cy="8" r={RING_RADIUS} fill="none" strokeWidth="3" />
      {share > 0 ? <circle cx="8" cy="8" r={RING_RADIUS} fill="none" strokeWidth="3" strokeLinecap="round" strokeDasharray={RING_LENGTH} strokeDashoffset={RING_LENGTH * (1 - share)} /> : null}
    </svg>
  );
}

/** The Composer's own provider, model and effort chip, read only. */
function AgentChip({ thread, info }: { thread: Thread; info: ThreadDetails | undefined }) {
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
function Crumb({ thread, lit, go, current }: { thread: Thread; lit: boolean; go: (id: string) => void; current?: boolean }) {
  return (
    <button type="button" className="threaded-hover-crumb" data-current={current ? "" : undefined} data-lit={lit || undefined} title={`${thread.displayTitle}\nOpen thread`} onClick={() => go(thread.id)}>
      <CrumbGlyph thread={thread} />
      <span className="threaded-hover-crumb-title">{thread.displayTitle}</span>
    </button>
  );
}

/** Holds a value's line while it loads, so the card does not change height under the pointer. */
const LOADING = "…";
const MAX_PARENTS = 3;
const DETAILS_WAIT = 120;
const MAX_KEPT = 100;
const details = new Map<string, ThreadDetails>();

/** The model and usage of a thread, read once per update of it, and only once the card has rested on it. */
function useDetails(rpc: Rpc, id: string, updatedAt: number) {
  const key = `${id}:${updatedAt}`;
  const [, repaint] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    if (details.has(key)) return;
    let live = true;
    const timer = setTimeout(() => {
      rpc.call("thread_details", { id }).then(
        (result) => {
          if (details.size >= MAX_KEPT) details.delete(details.keys().next().value as string);
          details.set(key, result);
          if (live) repaint();
        },
        () => undefined,
      );
    }, DETAILS_WAIT);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [rpc, id, key]);
  const exact = details.get(key);
  if (exact) return exact;
  // While a working thread's newest numbers load, its last ones are close.
  let previous: ThreadDetails | undefined;
  for (const [saved, value] of details) if (saved.startsWith(`${id}:`)) previous = value;
  return previous;
}

const works = new Map<string, ThreadWork>();

/** Changes and pull requests, read once per update of a thread after the card has rested on it. */
function useWork(rpc: Rpc, thread: Thread, stamp: number, environmentIds: readonly string[], on: boolean) {
  const key = `${thread.id}:${stamp}`;
  const ids = environmentIds.join(",");
  const [, repaint] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    if (!on || works.has(key)) return;
    let live = true;
    const timer = setTimeout(() => {
      rpc.call("thread_work", { id: thread.id, environmentId: thread.environment?.id ?? null, environmentIds: ids ? ids.split(",") : [] }).then(
        (result) => {
          if (works.size >= MAX_KEPT) works.delete(works.keys().next().value as string);
          works.set(key, result);
          if (live) repaint();
        },
        () => undefined,
      );
    }, DETAILS_WAIT);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [rpc, key, ids, on, thread.id, thread.environment?.id]);
  const exact = works.get(key);
  if (exact) return exact;
  let previous: ThreadWork | undefined;
  for (const [saved, value] of works) if (saved.startsWith(`${thread.id}:`)) previous = value;
  return previous;
}

const messages = new Map<string, ThreadMessage[]>();

/** The latest messages, on their own request so they do not wait for git. */
function useMessages(rpc: Rpc, id: string, updatedAt: number, limit: number, on: boolean) {
  const key = `${id}:${updatedAt}:${limit}`;
  const [, repaint] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    if (!on || messages.has(key)) return;
    let live = true;
    const timer = setTimeout(() => {
      rpc.call("thread_messages", { id, limit }).then(
        (result) => {
          if (messages.size >= MAX_KEPT) messages.delete(messages.keys().next().value as string);
          messages.set(key, result);
          if (live) repaint();
        },
        () => undefined,
      );
    }, DETAILS_WAIT);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [rpc, id, key, limit, on]);
  const exact = messages.get(key);
  if (exact) return exact;
  let previous: ThreadMessage[] | undefined;
  for (const [saved, value] of messages) if (saved.startsWith(`${id}:`)) previous = value;
  // Newest last, so a smaller count shows at once from a longer read.
  return previous?.slice(-limit);
}

/** BB's own pull request badge, opening the rows under it the way a row's pill opens its children. */
function PrWidget({ thread, prs, open, toggle }: { thread: Thread; prs: readonly WorkPullRequest[]; open: boolean; toggle: () => void }) {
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

function PrRow({ pr, open }: { pr: WorkPullRequest; open: (url: string) => void }) {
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

function FamilyRow({ thread, now, go, apart }: { thread: Thread; now: number; go: (id: string) => void; apart: boolean }) {
  const status = statusWord(thread, now);
  return (
    <button type="button" className="threaded-hover-family" onClick={() => go(thread.id)}>
      <span className="threaded-hover-dot" data-tone={status.tone} />
      <span className="threaded-hover-family-title">{thread.displayTitle}</span>
      <span className="threaded-hover-family-status">{apart ? `In Settled · ${status.word}` : status.word}</span>
    </button>
  );
}

let linkCount = 0;

/** Moves to one message through BB's own link. A counter makes each click a new address, so the same message scrolls again. */
function openMessage(href: string) {
  linkCount += 1;
  history.pushState(null, "", `${href}&go=${linkCount}`);
  dispatchEvent(new PopStateEvent("popstate"));
}

function Card({ store, thread: opened, projects, spot, pin }: { store: Store<Thread>; thread: Thread; projects: readonly PluginSidebarProject[]; spot: Open; pin?: Pinned }) {
  // A kept card stays through whatever it opens; only its close button or the thread's deletion ends it.
  const dismiss = () => {
    if (!pin) closeCard();
  };
  useEffect(() => store.subscribeThread(opened.id, () => {
    if (store.getThread(opened.id)) return;
    if (pin) removePin(pin.key);
    else closeCard();
  }), [store, opened.id, pin]);
  // The host only re-renders when the card opens or moves, so read the thread here to follow its changes.
  const thread = store.getThread(opened.id) ?? opened;
  const rpc = useRpc<typeof rpcContract>();
  const navigate = useBbNavigate();
  const { values } = useSettings();
  const [, repaint] = useReducer((count: number) => count + 1, 0);
  const [copied, setCopied] = useState<string | null>(null);
  const [prsOpen, setPrsOpen] = useState<string | null>(null);
  useEffect(() => store.subscribeThread(thread.id, repaint), [store, thread.id]);
  useEffect(() => store.subscribeSaved(repaint), [store]);
  // A working state anywhere under the crumbs changes which of them are lit.
  useEffect(() => store.subscribeLayout(repaint), [store]);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(null), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !menuHeld && !pin) closeCard();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [pin]);

  const now = Date.now();
  const saved = store.getSaved();
  const actions = rowActions(store, rpc);
  const id = thread.id;
  const project = projects.find((item) => item.id === thread.projectId);
  const color = saved.projects.colors[thread.projectId] ?? titleColors(projects, saved.projects.colors).get(thread.projectId);
  const isSuper = saved.superPins.includes(id);
  const isSettled = restsSettled(thread, saved.settled);
  const parents = ancestorsOf((other) => store.getThread(other), thread, MAX_PARENTS);
  // A settled child of an unsettled parent is listed in Settled, so the parent's row has no pill for it.
  const inSettled = (child: Thread) => sectionOf(child, saved.settled) === "settled" && standsAlone(child, thread, saved.settled);
  const family = childrenOf(store.threads(), id, MAX_CHILDREN, inSettled);
  const status = statusWord(thread, now);
  const lit = workingPath(store.threads(), isWorking);
  const projectWorks = [...store.threads()].some((other) => other.projectId === thread.projectId && !other.isArchived && isWorking(other));
  const ports = store.getPorts(id) ?? [];
  const limit = store.getLimit(id);
  const env = thread.environment;
  const branch = env?.branchName ?? env?.name;
  const stamp = refreshStamp(thread.updatedAt, isWorking(thread));
  const info = useDetails(rpc, id, stamp);
  const share = info ? contextShare(info) : null;
  const wantsWork = readBoolean(values, "hoverChanges");
  const latest = useMessages(rpc, id, stamp, readNumber(values, "hoverMessages"), readBoolean(values, "hoverReply"));
  const environmentIds = familyEnvironments(store.threads(), thread, MAX_WORK_ENVIRONMENTS);
  const work = useWork(rpc, thread, stamp, environmentIds, wantsWork);
  const showPrs = prsOpen === id && (work?.prs.length ?? 0) > 0 && readBoolean(values, "hoverChanges");
  const go = (target: string) => {
    dismiss();
    navigate.toThread(target);
  };
  const goToMessage = (seq: number | null) => {
    if (seq === null) return go(id);
    // Selecting text in a message is not a click on it.
    if (getSelection()?.toString()) return;
    dismiss();
    openMessage(messageHref(thread.projectId, id, seq, project?.isPersonal ?? false));
  };
  const copy = (name: string, text: string) => {
    void navigator.clipboard.writeText(text).then(() => setCopied(name), () => undefined);
  };
  const show = (key: BooleanKey) => readBoolean(values, key);
  const width = readNumber(values, "hoverWidth");
  // The sidebar's own row height, so the card's lines sit level with the rows beside it.
  const rowHeight = readNumber(values, "rowHeight") + (readChoice(values, "density") === "full" ? FULL_EXTRA : 0);
  const marks = [isSuper && "Super Pin", thread.isPinned && "Pinned", isSettled && "Settled", env?.isWorktree && "Worktree"].filter(Boolean).join(", ");
  // In the composer's second line, or on its own line when the composer is off.
  const agentDetails = show("hoverAgent") ? (
    <>
      <AgentChip thread={thread} info={info} />
      <Chip icon="UserRound" title="Permission mode">{info?.mode ? words(info.mode) : null}</Chip>
      {share !== null && info ? (
        <span className="threaded-hover-chip threaded-hover-context" title={`Context ${contextLabel(info)}`} role="img" aria-label={`Context ${contextLabel(info)}`}>
          <ContextRing share={share} />
        </span>
      ) : null}
    </>
  ) : null;
  const nowWord = status.tone === "quiet" ? null : status.tone === "work" ? <span className="animate-shine">Working...</span> : status.word;
  const messageBox = useRef<HTMLDivElement>(null);
  // Follows the newest message unless the reader has scrolled up.
  const followsEnd = useRef(true);
  const followsFor = useRef(id);
  if (followsFor.current !== id) {
    followsFor.current = id;
    followsEnd.current = true;
  }
  useLayoutEffect(() => {
    const box = messageBox.current;
    if (box && followsEnd.current) box.scrollTop = box.scrollHeight;
  }, [id, latest]);
  const node = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const card = node.current;
    if (!card) return;
    if (pin) return;
    placeCard(card, spot.rowTop);
    // The first place is not a move: the glide starts after it.
    if ("placed" in card.dataset) return;
    syncPhase(card);
    const frame = requestAnimationFrame(() => (card.dataset.placed = ""));
    return () => cancelAnimationFrame(frame);
  });

  return createPortal(
    <div
      ref={node}
      className="threaded-hover"
      role="dialog"
      aria-label={thread.displayTitle}
      data-pinned={pin ? "" : undefined}
      data-over-pins={!pin && readBoolean(values, "hoverAbovePins") ? "" : undefined}
      style={{ ...(pin ? pinStyle(pin) : { left: cardLeft(spot.edge, width, innerWidth) }), width, "--threaded-hover-row": `${rowHeight}px`, "--threaded-hover-color": color ?? "var(--foreground)" } as CSSProperties}
      onPointerEnter={pin ? undefined : enterCard}
      onPointerLeave={pin ? undefined : leaveCard}
      onPointerDownCapture={pin ? raisePin : undefined}
      onFocusCapture={pin ? raisePin : undefined}
      onBlurCapture={
        pin
          ? undefined
          : () => {
              // Left the composer with the pointer already elsewhere: the card goes now.
              requestAnimationFrame(() => {
                if (node.current && !node.current.matches(":hover")) leaveCard();
              });
            }
      }
    >
      {pin ? <PinBar pin={pin} title={thread.displayTitle} /> : <PinButton onPin={(card) => keepCard(id, card)} />}
      {show("hoverActions") ? (
        <div className="threaded-hover-actions">
          <Act icon="MoreHorizontal" title="All of bb's thread actions" disabled={!rowOf(id)} onClick={(event) => openFullMenu(id, event.clientX, event.clientY)} />
          <Act icon="Pin" label={thread.isPinned ? "Unpin" : "Pin"} title={thread.isPinned ? "Unpin" : "Pin in its project"} on={thread.isPinned} onClick={() => actions.pin(id)} />
          <Act icon="Star" label="Super Pin" title={isSuper ? "Remove Super Pin" : "Super Pin"} on={isSuper} onClick={() => actions.superPin(id)} />
          <Act icon="Check" label={isSettled ? "Unsettle" : "Settle"} title={isSettled ? "Unsettle" : "Settle"} on={isSettled} onClick={() => actions.settle(id)} />
          <Act
            icon="PanelRight"
            label="Split"
            title="Open in a split"
            onClick={() => {
              dismiss();
              navigate.toThread(id, { split: true });
            }}
          />
          {limit?.continueId ? <Act icon="Clock" label="Cancel" title="Cancel the scheduled Continue" onClick={() => void rpc.call("limit_cancel", { id }).catch(() => undefined)} /> : null}
          {limit && !limit.continueId && !limit.retrying && limit.resetsAt !== null ? <Act icon="Clock" label="Continue" title="Continue after the limit resets" onClick={() => void rpc.call("limit_continue", { id, at: null }).catch(() => undefined)} /> : null}
        </div>
      ) : null}
      <div className="threaded-hover-crumbs" data-phase={show("phaseLines") ? "" : undefined}>
        {project ? (
          <span className="threaded-hover-project" data-live={projectWorks || undefined} title={`Project ${project.name}`}>
            <IconsOn.Provider value={show("projectIcons")}>
              <ProjectIcon projectId={project.id} title={project.name} />
            </IconsOn.Provider>
            <span>{project.name}</span>
            <i data-lit={lit.has((parents[0] ?? thread).id) || undefined} aria-label="contains">—</i>
          </span>
        ) : null}
        {parents.map((parent, index) => (
          <span key={parent.id} className="threaded-hover-parent">
            <Crumb thread={parent} lit={lit.has(parent.id)} go={go} />
            <i data-lit={lit.has((parents[index + 1] ?? thread).id) || undefined} aria-label="contains">—</i>
          </span>
        ))}
        <Crumb thread={thread} lit={lit.has(id)} go={go} current />
      </div>
      {show("hoverTimes") ? (
        <div className="threaded-hover-chips">
          <Chip icon="Clock" title={`Updated ${ago(thread.updatedAt, now)}`}>{ago(thread.updatedAt, now)}</Chip>
          <Chip icon="Plus" title={`Created ${ago(thread.createdAt, now)}`}>{ago(thread.createdAt, now)}</Chip>
          <Chip icon="MessageSquare" title="Turns">{info ? `${info.turns}${info.turnsCapped ? "+" : ""}` : LOADING}</Chip>
          <Chip title="State">{marks || null}</Chip>
          <Chip icon="Zap" title={limit?.message ?? "Limit"}>{limit ? (limit.resetsAt ? `Resets ${clock(limit.resetsAt)}` : "Rate limited") : null}</Chip>
        </div>
      ) : null}
      {agentDetails && !show("hoverComposer") ? <div className="threaded-hover-chips">{agentDetails}</div> : null}
      {show("hoverLocation") || show("hoverChanges") ? (
        <div className="threaded-hover-chips">
          {show("hoverLocation") ? (
            <>
              <Chip icon="Plug02" title="Host" keep>{thread.host?.name}</Chip>
              <Chip icon="Folder" title={env?.path ?? "Folder"}>{shortPath(env?.path)}</Chip>
              {branch ? (
                <button type="button" className="threaded-hover-chip threaded-hover-copy" title={`${branch}\nCopy branch name`} aria-label={`Copy branch name ${branch}`} onClick={() => copy("branch", branch)}>
                  <Icon name={copied === "branch" ? "Check" : "GitBranch"} aria-hidden />
                  <span>{copied === "branch" ? "Copied" : branch}</span>
                </button>
              ) : null}
            </>
          ) : null}
          {show("hoverChanges") && work ? (
            <span className="threaded-hover-end">
              {work.changes ? (
                <span className="threaded-hover-diff" title={`${work.changes.files} uncommitted file${work.changes.files === 1 ? "" : "s"}`}>
                  <b>+{shortCount(work.changes.insertions)}</b> <u>−{shortCount(work.changes.deletions)}</u>
                </span>
              ) : null}
              <PrWidget thread={thread} prs={work.prs} open={showPrs} toggle={() => setPrsOpen(showPrs ? null : id)} />
            </span>
          ) : null}
        </div>
      ) : null}
      {showPrs && work ? (
        <div className="threaded-hover-prs">
          {work.prs.map((pr) => (
            <PrRow key={pr.number} pr={pr} open={(url) => navigate.openUrl(url)} />
          ))}
        </div>
      ) : null}
      {show("hoverReply") ? (
        <div
          ref={messageBox}
          className="threaded-hover-messages"
          style={{ "--threaded-hover-messages": `${readNumber(values, "hoverMessagesHeight")}px`, "--threaded-message-lines": readNumber(values, "hoverMessageLines") } as CSSProperties}
          onScroll={(event) => {
            const box = event.currentTarget;
            followsEnd.current = box.scrollHeight - box.scrollTop - box.clientHeight < 24;
          }}
        >
          {latest === undefined ? <p className="threaded-hover-message" data-role="agent">{LOADING}</p> : null}
          {latest?.length === 0 ? <p className="threaded-hover-message" data-role="agent">No messages yet</p> : null}
          {latest?.map((message, index) => (
            <p
              key={message.seq ?? index}
              className="threaded-hover-message"
              data-role={message.role}
              data-link=""
              role="link"
              tabIndex={0}
              title={show("hoverMessageTip") ? undefined : message.text}
              data-message-seq={show("hoverMessageTip") && message.seq !== null ? message.seq : undefined}
              data-message-thread={id}
              onClick={() => goToMessage(message.seq)}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                goToMessage(message.seq);
              }}
            >
              <span>{message.text}</span>
              {message.at === null ? null : (
                <time className="threaded-hover-message-time" title={new Date(message.at).toLocaleString()}>
                  {ageLabel(message.at, Date.now())}
                </time>
              )}
            </p>
          ))}
        </div>
      ) : null}
      {nowWord && !show("hoverComposer") ? <div className="threaded-hover-now threaded-status" data-tone={status.tone}>{nowWord}</div> : null}
      {show("hoverComposer") ? (
        <MiniComposer
          key={id}
          id={id}
          title={thread.displayTitle}
          details={
            <>
              {agentDetails}
              <span className="threaded-mini-now threaded-status" data-tone={status.tone}>{nowWord ?? "Idle"}</span>
            </>
          }
          working={isWorking(thread)}
          onSent={() => {
            followsEnd.current = true;
          }}
        />
      ) : null}
      {show("hoverPorts") && ports.length > 0 ? (
        <section className="threaded-hover-section">
          <h4>Ports</h4>
          <div className="threaded-hover-ports">
            {ports.map((item) => (
              <span key={item.port} className="threaded-hover-port">
                <button type="button" title={`Open localhost:${item.port}`} onClick={() => navigate.openUrl(`http://localhost:${item.port}`)}>
                  :{item.port} <small>{item.name}</small>
                </button>
                {item.pid !== null ? (
                  <button type="button" aria-label={`Stop port ${item.port}`} title="Stop" onClick={() => void rpc.call("port_stop", { id, port: item.port }).catch(() => undefined)}>
                    ✕
                  </button>
                ) : null}
              </span>
            ))}
          </div>
        </section>
      ) : null}
      {show("hoverFamily") && family.total > 0 ? (
        <section className="threaded-hover-section">
          <h4>Children · {family.total}{family.apart > 0 ? ` · ${family.apart} in Settled` : ""}</h4>
          <div className="threaded-hover-children">
            {family.shown.map((child) => (
              <FamilyRow key={child.id} thread={child} now={now} go={go} apart={inSettled(child)} />
            ))}
          </div>
          {family.total > family.shown.length ? <small className="threaded-hover-more">{family.total - family.shown.length} more</small> : null}
        </section>
      ) : null}
    </div>,
    pin ? pinLayer() : document.body,
  );
}

/** The hover card becomes a kept one where it stands. */
function keepCard(key: string, card: HTMLElement) {
  addPin(key, card);
  closeCard();
}

const noPlace = () => {};
const enterProjectCard = () => enterCard();
const leaveProjectCard = () => leaveCard();
const closeProjectCard = () => closeCard();

export function HoverHost({ store, projects }: { store: Store<Thread>; projects: Context<readonly PluginSidebarProject[]> }) {
  const spot = useSyncExternalStore(subscribe, () => open);
  const list = useContext(projects);
  const { values } = useSettings();
  const pinned = useSyncExternalStore(subscribePins, getPins);
  const rpc = useRpc<typeof rpcContract>();
  const savedPins = useSyncExternalStore(store.subscribeSaved, () => store.getSaved().pins);
  useEffect(() => syncPins(savedPins), [savedPins]);
  useEffect(
    () =>
      setPinWriter((next) => {
        store.apply({ kind: "pins", pins: next });
        void rpc.call("pins", { value: next }).catch(() => undefined);
      }),
    [store, rpc],
  );
  // A thread deleted while the app was closed leaves no card behind.
  useEffect(() => {
    if (store.size === 0) return;
    for (const pin of pinned) if (!pin.key.startsWith(PROJECT_KEY) && !store.getThread(pin.key)) removePin(pin.key);
  }, [store, pinned]);
  // Touch screens have no hover cards, and a card placed on a wide screen would cover a phone.
  const canHover = matchMedia("(hover: hover)").matches;
  useEffect(() => () => queueMicrotask(clearPinLayer), []);
  // By key, so a change of front card does not reorder React's children; the order on screen is each card's z-index.
  const keptCards = (canHover ? [...pinned].sort((a, b) => (a.key < b.key ? -1 : 1)) : []).map((pin) => {
    if (pin.key.startsWith(PROJECT_KEY)) {
      const project = list.find((item) => item.id === pin.key.slice(PROJECT_KEY.length));
      return project ? <ProjectCard key={pin.key} project={project} left={0} rowTop={0} place={noPlace} onEnter={noPlace} onLeave={noPlace} close={noPlace} pin={pin} /> : null;
    }
    const held = store.getThread(pin.key);
    return held ? <Card key={pin.key} store={store} thread={held} projects={list} spot={{ id: pin.key, edge: 0, rowTop: 0 }} pin={pin} /> : null;
  });
  const tipsOn = canHover && readBoolean(values, "hoverCard") && readBoolean(values, "hoverReply") && readBoolean(values, "hoverMessageTip") && (spot !== null || pinned.length > 0);
  const kept = [<MessageTipHost key="message-tip" active={tipsOn} hold={enterProjectCard} release={leaveProjectCard} />, ...keptCards];
  if (spot?.id.startsWith(PROJECT_KEY)) {
    const projectId = spot.id.slice(PROJECT_KEY.length);
    const project = list.find((item) => item.id === projectId);
    if (!project) return kept;
    return (
      <>
        {kept}
        <ProjectCard key={project.id} project={project} left={cardLeft(spot.edge, readNumber(values, "hoverWidth"), innerWidth)} rowTop={spot.rowTop} place={placeCard} onEnter={enterProjectCard} onLeave={leaveProjectCard} close={closeProjectCard} onPin={(card) => keepCard(spot.id, card)} />
      </>
    );
  }
  const thread = spot ? store.getThread(spot.id) : undefined;
  if (!spot || !thread) return kept;
  return (
    <>
      {kept}
      <Card store={store} thread={thread} projects={list} spot={spot} />
    </>
  );
}
