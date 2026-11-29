// The hover card and the card a kept one is drawn from. Its listeners sit on the list; a timer runs only while the
// pointer is deciding between a row and the card. Rows and actions are arranged in `cardLayout.ts`.
import { activityAt } from "./worked";
import { ThreadStatus } from "./Spinner";
import { CARD_ACTIONS, CARD_ROWS, readCardOff, readCardOrder, type CardAction, type CardRow } from "./cardLayout";
import { useContext, useEffect, useLayoutEffect, useReducer, useRef, useState, useSyncExternalStore, type Context, type CSSProperties, type MouseEvent, Fragment, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { experimental_Icon as Icon, useBbNavigate, useRealtime, useRpc, useSettings, type PluginSidebarProject, type PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { aimsAtCard, cardLeft, cardTop, childEdge, childrenOf, contextLabel, contextShare, workStamp, messageHref, refreshStamp, shortCount, shortPath, startGlide } from "./hoverInfo";
import { ageLabel, statusWord, threadFoldKey, titleColors } from "./layout";
import { CardList } from "./List";
import { CLEAN_CHANNEL, FULL_EXTRA, MAX_WORK_ENVIRONMENTS, readBoolean, readChoice, readNumber, type BooleanKey, type CleanNotice, readText } from "./shared";
import { familyEnvironments } from "./hoverWork";
import { IconsOn, PathGlyph, ProjectIcon, SuperPinIcon } from "./Items";
import { addPin, callOutPin, clearPinLayer, getPins, isPinnedKey, MiniComposer, PinBar, pinLayer, pinStyle, raisePin, removePin, setPinWriter, subscribePins, syncPins, type Pinned, FLOAT_ICON } from "./PinnedCard";
import { MessageTipHost } from "./MessageTip";
import { ProjectCard } from "./ProjectCard";
import { isWorking, type Store, restsSettled } from "./store";
import { syncPhase } from "./phase";
import { FOLDER_PATH, sendToFolder } from "./folders";
import { folderIconPath } from "./folderIcons";
import { words, clock, ago, Act, Chip, ContextRing, AgentChip, Crumb, TitleEdit, LOADING, PrWidget, PrRow, ListPill, CrumbRow } from "./hoverParts";
import { details, useDetails, useWork, refreshMessages, useMessages } from "./hoverData";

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
const HOVER_ONLY = ".threaded-hover:not([data-pinned]):not([data-child])";
/** What the card is for: a thread's id, or a project's with a prefix no thread id has. */
const hoverKey = (element: Element | null | undefined) => {
  const thread = element?.getAttribute("data-threaded-id");
  if (thread) return thread;
  const project = element?.getAttribute("data-threaded-project");
  return project ? PROJECT_KEY + project : null;
};

/**
 * On whole screen pixels. The sidebar's edge is a fraction of one at a display scale like 110%, and a card placed between
 * pixels draws each of its lines snapped on its own: the title row's edge came out a pixel off the list's below it.
 */
const toPixels = (value: number) => Math.round(value * devicePixelRatio) / devicePixelRatio;

/** The one place the card's height is read. Written as a variable, so moving it renders nothing. */
function placeCard(node: HTMLElement, rowTop: number) {
  let top = cardTop(rowTop, node.offsetHeight, innerHeight);
  const now = parseFloat(node.style.getPropertyValue("--threaded-hover-y"));
  // Under the pointer a card only moves up, and only as far as it must to fit. Moving down when its list opens would slide it out from under the pointer.
  if ((pointerOnCard() || typingInCard()) && Number.isFinite(now) && top > now) top = cardTop(now, node.offsetHeight, innerHeight);
  node.style.setProperty("--threaded-hover-y", `${toPixels(top)}px`);
}

/** Places the card again whenever its height changes: messages arriving, or its list opening or shutting. */
export function useFitCard(node: { current: HTMLElement | null }, rowTop: number, place: (node: HTMLElement, rowTop: number) => void, off: boolean) {
  const top = useRef(rowTop);
  top.current = rowTop;
  useEffect(() => {
    const card = node.current;
    if (!card || off) return;
    const watch = new ResizeObserver(() => place(card, top.current));
    watch.observe(card);
    return () => watch.disconnect();
  }, [node, place, off]);
}
let open: Open | null = null;
const listeners = new Set<() => void>();
const set = (next: Open | null) => {
  if (next === open) return;
  if (child && next?.id !== open?.id) closeChild();
  open = next;
  listeners.forEach((listener) => listener());
};

/*
 * A child card: the card of a thread in an open card's list, beside that card. One at a time, and only from a main or
 * kept card, never from another child card. While the pointer is on it the card it came from stays open.
 */
let child: Open | null = null;
const childListeners = new Set<() => void>();
const setChild = (next: Open | null) => {
  if (next === child) return;
  child = next;
  childListeners.forEach((listener) => listener());
};
const subscribeChild = (listener: () => void) => {
  childListeners.add(listener);
  return () => void childListeners.delete(listener);
};
let childTimer = 0;
let onChild = false;
const childClear = () => {
  if (childTimer) clearTimeout(childTimer);
  childTimer = 0;
};
function closeChild() {
  childClear();
  const held = onChild;
  onChild = false;
  setChild(null);
  // Closed under the pointer (floated, or a thread opened from it): no leave comes, so the sidebar's tracker would think
  // the pointer is still on a card and ignore every row. Hand it back unless the pointer really is on the main card.
  if (held && !document.querySelector(HOVER_ONLY)?.matches(":hover")) leaveCard();
}
const closeChildSoon = () => {
  if (typingIn(CHILD_CARD)) return;
  childClear();
  childTimer = window.setTimeout(closeChild, CLOSE_DELAY);
};
const CHILD_CARD = ".threaded-hover[data-child]";

function placeChild(node: HTMLElement, rowTop: number) {
  let top = cardTop(rowTop, node.offsetHeight, innerHeight);
  const now = parseFloat(node.style.getPropertyValue("--threaded-hover-y"));
  if (onChild && Number.isFinite(now) && top > now) top = cardTop(now, node.offsetHeight, innerHeight);
  node.style.setProperty("--threaded-hover-y", `${toPixels(top)}px`);
}

/** Opens a child card for the rows of a card's list. `delay` is null while hover cards are off. */
export function attachChildHover(list: HTMLElement, delay: () => number | null) {
  let over: Element | null = null;
  const onOver = (event: PointerEvent) => {
    if (event.pointerType === "touch" || typingIn(CHILD_CARD)) return;
    // A child card's own list opens nothing more: one level is enough to follow a family.
    if (list.closest(CHILD_CARD)) return;
    const row = (event.target as Element).closest?.("[data-threaded-id]") ?? null;
    if (row === over) return;
    over = row;
    const wait = delay();
    const id = row?.getAttribute("data-threaded-id");
    if (!row || !id || wait === null) {
      if (child && !onChild) closeChildSoon();
      else if (!child) childClear();
      return;
    }
    if (child?.id === id) return childClear();
    const show = () => {
      childTimer = 0;
      const card = list.closest<HTMLElement>(".threaded-hover");
      if (over !== row || !row.isConnected || !card) return;
      setChild({ id, edge: childEdge(card.getBoundingClientRect(), card.offsetWidth, innerWidth), rowTop: row.getBoundingClientRect().top });
    };
    childClear();
    // Moving between rows with a child card open switches at once, as the sidebar does.
    if (child) show();
    else childTimer = window.setTimeout(show, wait);
  };
  const onLeave = () => {
    over = null;
    if (child && !onChild) closeChildSoon();
    else if (!child) childClear();
  };
  list.addEventListener("pointerover", onOver);
  list.addEventListener("pointerleave", onLeave);
  return () => {
    list.removeEventListener("pointerover", onOver);
    list.removeEventListener("pointerleave", onLeave);
    if (child && list.closest(".threaded-hover")?.contains(document.querySelector(CHILD_CARD))) closeChild();
    else if (!child) childClear();
  };
}

/** What a card does with the pointer: the main card answers to the sidebar's tracker, a child card to its own. */
type CardHooks = { enter: () => void; leave: () => void; close: () => void; place: (node: HTMLElement, rowTop: number) => void; pointerOn: () => boolean };
const MAIN_HOOKS: CardHooks = {
  enter: () => enterCard(),
  leave: () => leaveCard(),
  close: () => closeCard(),
  place: (node, rowTop) => placeCard(node, rowTop),
  pointerOn: () => pointerOnCard(),
};
const CHILD_HOOKS: CardHooks = {
  // The card it came from stays while the pointer is here: it is that card's pointer, one card over.
  enter: () => {
    onChild = true;
    childClear();
    enterCard();
  },
  leave: () => {
    onChild = false;
    // Typing here holds both cards; losing focus calls this again.
    if (typingIn(CHILD_CARD)) return;
    closeChildSoon();
    // Back on the card it came from, that card's own enter has already kept it.
    if (!document.querySelector(HOVER_ONLY)?.matches(":hover")) leaveCard();
  },
  close: () => closeChild(),
  place: (node, rowTop) => placeChild(node, rowTop),
  pointerOn: () => onChild,
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

let closeCard = () => set(null);
let enterCard = () => {};
let leaveCard = () => {};
/** Whether the pointer is on the card, by its own enter and leave: `:hover` can lag a card that just grew under a still pointer. */
let pointerOnCard = () => false;
/**
 * Whether the reader is in one of the card's fields, which holds it open with the pointer elsewhere (a colour picker's
 * popup, or just typing). Separate from where the pointer is, so losing focus can close the card. A kept card's or a
 * child card's fields do not count: they hold nothing but themselves.
 */
const FIELDS = "input[type=color], textarea, .threaded-hover-title-edit input";
const typingIn = (card: string) => document.activeElement?.matches?.(FIELDS) === true && document.activeElement.closest(card) !== null;
const typingInCard = () => typingIn(HOVER_ONLY);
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
    callOutPin(null);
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
    // Already on screen as a kept card: that card lights up instead.
    if (isPinnedKey(id)) {
      callOutPin(id);
      return set(null);
    }
    set({ id, edge: edgeOf(), rowTop: row.getBoundingClientRect().top });
  };
  const showSoon = (wait: number) => {
    clear();
    waiting = "show";
    timer = window.setTimeout(show, wait);
  };
  const onOver = (event: PointerEvent) => {
    if (event.pointerType === "touch" || "dragging" in list.dataset || onCard || menuHeld || typingInCard()) return;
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
    callOutPin(null);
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
    callOutPin(null);
    // React reports entering the card before the browser reports leaving the list.
    if (onCard || typingInCard()) return;
    if (open) closeSoon();
    else clear();
  };
  const onMove = (event: PointerEvent) => {
    pointer = { x: event.clientX, y: event.clientY };
  };
  // Rows move under a still pointer: the card glides to the row now there, without a render when it is the same one.
  const follow = () => {
    frame = 0;
    if (!open || !pointer || onCard || menuHeld || typingInCard()) return;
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
  pointerOnCard = () => onCard;
  leaveCard = () => {
    onCard = false;
    over = null;
    // Losing focus calls this again.
    if (!typingInCard()) closeSoon();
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
    pointerOnCard = () => false;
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


const COPIED_MS = 1200;

/** A folder's icon at the size of bb's action icons. */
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

const MAX_PARENTS = 3;
let linkCount = 0;

/** How long BB gets to open the thread before the jump to its message is dropped. */
const OPEN_WAIT = 1500;

/**
 * Opens the thread through BB, so its history loads as on any other open, then moves to the message with BB's own link.
 * A counter makes each click a new address, so the same message scrolls again.
 */
export function openMessage(threadId: string, href: string, toThread: (id: string) => void) {
  const go = ++linkCount;
  const hash = `${href.slice(href.indexOf("#"))}&go=${go}`;
  const here = () => location.pathname.endsWith(`/threads/${encodeURIComponent(threadId)}`);
  const key = () => Math.random().toString(36).slice(2, 10);
  const address = () => `${location.pathname}${location.search}${hash}`;
  const announce = (state: unknown) => dispatchEvent(new PopStateEvent("popstate", { state }));
  if (here()) {
    const state = { usr: null, key: key(), idx: (history.state?.idx ?? 0) + 1 };
    history.pushState(state, "", address());
    return announce(state);
  }
  toThread(threadId);
  const started = performance.now();
  const land = () => {
    if (go !== linkCount || performance.now() - started > OPEN_WAIT) return;
    if (!here()) return void requestAnimationFrame(land);
    // In place of the entry BB just added, so Back returns to the thread the click came from.
    requestAnimationFrame(() => {
      if (go !== linkCount || !here()) return;
      const state = { ...history.state, key: key() };
      history.replaceState(state, "", address());
      announce(state);
    });
  };
  requestAnimationFrame(land);
}

function Card({ store, thread: opened, projects, spot, pin, nested }: { store: Store<Thread>; thread: Thread; projects: readonly PluginSidebarProject[]; spot: Open; nested?: boolean; pin?: Pinned }) {
  const hooks = nested ? CHILD_HOOKS : MAIN_HOOKS;
  // A kept card stays through whatever it opens; only its close button or the thread's deletion ends it.
  const dismiss = () => {
    if (!pin) hooks.close();
  };
  useEffect(() => store.subscribeThread(opened.id, () => {
    if (store.getThread(opened.id)) return;
    if (pin) removePin(pin.key);
    else hooks.close();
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
  // A child arriving or leaving changes the Children section.
  useEffect(() => store.subscribeLayout(repaint), [store]);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(null), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  const [renaming, setRenaming] = useState<string | null>(null);
  // The card whose folder choices are open under its actions.
  const [filing, setFiling] = useState<string | null>(null);
  const [listFlipped, setListFlipped] = useState<string | null>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !menuHeld && !pin) hooks.close();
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
  const superOn = readBoolean(values, "superPinsOn");
  const isSuper = superOn && saved.superPins.includes(id);
  const folders = saved.projects.folders?.[thread.projectId] ?? [];
  const filedIn = thread.parentThreadId ? undefined : folders.find((folder) => folder.id === saved.filed?.[id]);
  const isSettled = restsSettled(thread, saved.settled);
  // A settled child of an unsettled parent is listed in Settled, so the parent's row has no pill for it.
  const family = childrenOf(store.threads(), id);
  const listOn = readBoolean(values, "hoverFamily");
  // Flipped from the setting's default for this card only; another thread's card starts at the default again.
  const listOpen = (listFlipped === id) !== readBoolean(values, "hoverListThread");
  const listHeight = Math.round((innerHeight * readNumber(values, "hoverListView")) / 100);
  const status = statusWord(thread, now);
  const ports = store.getPorts(id) ?? [];
  const limit = store.getLimit(id);
  const env = thread.environment;
  const branch = env?.branchName ?? env?.name;
  const stamp = refreshStamp(thread.updatedAt, isWorking(thread));
  const info = useDetails(rpc, id, stamp);
  const share = info ? contextShare(info) : null;
  const wantsWork = readBoolean(values, "hoverChanges");
  const read = useMessages(rpc, id, `${thread.updatedAt}:${thread.status}:${thread.hasPendingInteraction}:${thread.queuedWork}`, readNumber(values, "hoverMessages"), readBoolean(values, "hoverReply"));
  // A question bb no longer has waiting is history, whatever its log says.
  const latest = thread.hasPendingInteraction ? read : read?.filter((message) => message.role !== "question");
  const history = latest?.filter((message) => message.role !== "queued");
  const queue = latest?.filter((message) => message.role === "queued") ?? [];
  const environmentIds = familyEnvironments(store.threads(), thread, MAX_WORK_ENVIRONMENTS);
  const work = useWork(rpc, thread, workStamp(thread.updatedAt, isWorking(thread)), environmentIds, wantsWork);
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
    openMessage(id, messageHref(thread.projectId, id, seq, project?.isPersonal ?? false), navigate.toThread);
  };
  const copy = (name: string, text: string) => {
    void navigator.clipboard.writeText(text).then(() => setCopied(name), () => undefined);
  };
  const show = (key: BooleanKey) => readBoolean(values, key);
  const width = readNumber(values, "hoverWidth");
  // The sidebar's own row height, so the card's lines sit level with the rows beside it.
  const rowHeight = readNumber(values, "rowHeight") + (readChoice(values, "density") === "full" ? FULL_EXTRA : 0);
  const marks = [isSuper && "Super Pin", thread.isPinned && "Pinned", isSettled && "Settled", env?.isWorktree && "Worktree"].filter(Boolean).join(", ");
  // The composer's second line.
  const agentDetails = (
    <>
      <AgentChip thread={thread} info={info} />
      <Chip icon="UserRound" title="Permission mode">{info?.mode ? words(info.mode) : null}</Chip>
      {share !== null && info ? (
        <span className="threaded-hover-chip threaded-hover-context" data-threaded-tip={`Context ${contextLabel(info)}`} role="img" aria-label={`Context ${contextLabel(info)}`}>
          <ContextRing share={share} />
        </span>
      ) : null}
    </>
  );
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
    hooks.place(card, spot.rowTop);
    // The first place is not a move: the glide starts after it.
    if ("placed" in card.dataset) return;
    syncPhase(card);
    return startGlide(card);
  });
  useFitCard(node, spot.rowTop, hooks.place, Boolean(pin));

  const actionOrder = readCardOrder(readText(values, "hoverActionOrder"), CARD_ACTIONS);
  const actionsOff = readCardOff(readText(values, "hoverActionsOff"), CARD_ACTIONS);
  const rowOrder = readCardOrder(readText(values, "hoverSectionOrder"), CARD_ROWS);
  const actionsInBar = Boolean(pin) && show("hoverActionsInBar");
  const actionNodes: Record<CardAction, ReactNode> = {
    // Greyed on a kept card with its actions in their own row; in the drag bar it is left out.
    float: (
      <Act
        icon={FLOAT_ICON}
        label="Float"
        title={pin ? "Already floating" : "Float this card on top"}
        disabled={pin !== undefined && pin !== null}
        onClick={(event) => {
          const card = event.currentTarget.closest<HTMLElement>(".threaded-hover");
          if (card) keepCard(id, card);
        }}
      />
    ),
    pin: <Act icon="Pin" label={thread.isPinned ? "Unpin" : "Pin"} title={thread.isPinned ? "Unpin" : thread.parentThreadId ? "Pin to the top of its parent" : "Pin in its project"} on={thread.isPinned} onClick={() => actions.pin(id)} />,
    super: superOn ? <Act icon={<SuperPinIcon />} label="Super Pin" title={isSuper ? "Remove Super Pin" : "Super Pin"} on={isSuper} onClick={() => actions.superPin(id)} /> : null,
    settle: <Act icon="Check" label={isSettled ? "Unsettle" : "Settle"} title={isSettled ? "Unsettle" : "Settle"} on={isSettled} onClick={() => actions.settle(id)} />,
    folder: (
      <Act
        icon={<PathGlyph path={FOLDER_PATH} />}
        label="Folder"
        title={folders.length ? (filedIn ? `In ${filedIn.name}: send to another folder` : "Send to Folder") : "No folders in this project yet: add them in its settings"}
        on={filing === id || filedIn !== undefined}
        disabled={folders.length === 0}
        onClick={() => setFiling((before) => (before === id ? null : id))}
      />
    ),
    rename: <Act icon="Edit" label="Rename" title="Rename this thread" on={renaming === id} onClick={() => setRenaming(id)} />,
    split: (
      <Act
        icon="PanelRight"
        label="Split"
        title="Open in a split"
        onClick={() => {
          dismiss();
          navigate.toThread(id, { split: true });
        }}
      />
    ),
    more: <Act icon="MoreHorizontal" label="More" title="All of bb's thread actions" disabled={!rowOf(id)} onClick={(event) => openFullMenu(id, event.clientX, event.clientY)} />,
  };
  const cardRows: Record<CardRow, ReactNode> = {
    actions: (
      <>
      {show("hoverActions") ? (
        <div className="threaded-hover-actions" data-icons={show("hoverActionLabels") ? undefined : ""}>
          {actionOrder.filter((action) => !actionsOff.has(action) && !(action === "float" && actionsInBar)).map((action) => <Fragment key={action}>{actionNodes[action]}</Fragment>)}
          {limit?.continueId ? <Act icon="Clock" label="Cancel" title="Cancel the scheduled Continue" onClick={() => void rpc.call("limit_cancel", { id }).catch(() => undefined)} /> : null}
          {limit && !limit.continueId && !limit.retrying && limit.resetsAt !== null ? <Act icon="Clock" label="Continue" title="Continue after the limit resets" onClick={() => void rpc.call("limit_continue", { id, at: null }).catch(() => undefined)} /> : null}
        </div>
      ) : null}
      {filing === id && folders.length > 0 ? (
        <div className="threaded-hover-folders" role="group" aria-label="Send to folder">
          {folders.map((folder) => (
            <button key={folder.id} type="button" aria-pressed={folder.id === filedIn?.id} onClick={() => void sendToFolder(store, rpc, id, folder.id).then(() => setFiling(null))}>
              <PathGlyph path={folderIconPath(folder.icon)} />
              <span>{folder.name}</span>
            </button>
          ))}
          {filedIn ? (
            <button type="button" onClick={() => void sendToFolder(store, rpc, id, null).then(() => setFiling(null))}>
              <span>Out of folder</span>
            </button>
          ) : null}
        </div>
      ) : null}
      </>
    ),
    title: (
      <>
      <CrumbRow
        project={project}
        threadId={id}
        maxParents={MAX_PARENTS}
        go={go}
        phase={show("phaseLines")}
        icons={show("projectIcons")}
        end={listOn ? <ListPill foldKey={threadFoldKey(id)} count={family.length} open={listOpen} onToggle={() => setListFlipped((before) => (before === id ? null : id))} name="child threads" /> : null}
      >
        {renaming === id ? <TitleEdit thread={thread} onDone={() => setRenaming(null)} /> : <Crumb id={id} go={go} current />}
      </CrumbRow>
      {listOn && family.length > 0 ? <CardList key={id} threadId={id} maxHeight={listHeight} go={go} open={listOpen} /> : null}
      </>
    ),
    times: (
      <>
      {show("hoverTimes") ? (
        <div className="threaded-hover-chips">
          <Chip icon="Clock" title={`Last active ${ago(activityAt(thread), now)}`}>{ago(activityAt(thread), now)}</Chip>
          <Chip icon="Plus" title={`Created ${ago(thread.createdAt, now)}`}>{ago(thread.createdAt, now)}</Chip>
          <Chip icon="MessageSquare" title="Turns">{info ? `${info.turns}${info.turnsCapped ? "+" : ""}` : LOADING}</Chip>
          <Chip title="State">{marks || null}</Chip>
          <Chip icon="Zap" title={limit?.message ?? "Limit"}>{limit ? (limit.resetsAt ? `Resets ${clock(limit.resetsAt)}` : "Rate limited") : null}</Chip>
        </div>
      ) : null}
      </>
    ),
    location: (
      <>
      {show("hoverLocation") || show("hoverChanges") ? (
        <div className="threaded-hover-chips">
          {show("hoverLocation") ? (
            <>
              <Chip icon="Plug02" title="Host" keep>{thread.host?.name}</Chip>
              <Chip icon="Folder" title={env?.path ?? "Folder"}>{shortPath(env?.path)}</Chip>
              {branch ? (
                <button type="button" className="threaded-hover-chip threaded-hover-copy" data-threaded-tip={`${branch}\nCopy branch name`} aria-label={`Copy branch name ${branch}`} onClick={() => copy("branch", branch)}>
                  <Icon name={copied === "branch" ? "Check" : "GitBranch"} aria-hidden />
                  <span>{copied === "branch" ? "Copied" : branch}</span>
                </button>
              ) : null}
            </>
          ) : null}
          {show("hoverChanges") && work ? (
            <span className="threaded-hover-end">
              {work.changes ? (
                <span className="threaded-hover-diff" data-threaded-tip={`${work.changes.files} uncommitted file${work.changes.files === 1 ? "" : "s"}`}>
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
      </>
    ),
    messages: (
      <>
      {show("hoverReply") ? (
        // The frame carries the divider, so the scroller's fade never touches it.
        <div className="threaded-hover-messages-frame">
        <div
          ref={messageBox}
          className="threaded-hover-messages"
          style={{ "--threaded-hover-messages": readChoice(values, "hoverMessagesUnit") === "pixels" ? `${readNumber(values, "hoverMessagesHeight")}px` : `${readNumber(values, "hoverMessagesView")}vh`, "--threaded-message-lines": readNumber(values, "hoverMessageLines") } as CSSProperties}
          onScroll={(event) => {
            const box = event.currentTarget;
            followsEnd.current = box.scrollHeight - box.scrollTop - box.clientHeight < 24;
          }}
        >
          {latest === undefined ? <p className="threaded-hover-message" data-role="agent">{LOADING}</p> : null}
          {history?.length === 0 && queue.length === 0 ? <p className="threaded-hover-message" data-role="agent">No messages yet</p> : null}
          {history?.map((message, index) => (
            <p
              key={message.seq ?? index}
              className="threaded-hover-message"
              data-role={message.role}
              data-link=""
              role="link"
              tabIndex={0}
              data-threaded-tip={show("hoverMessageTip") ? undefined : message.text}
              data-message-seq={show("hoverMessageTip") && message.seq !== null ? message.seq : undefined}
              data-message-thread={id}
              onClick={() => goToMessage(message.role === "question" || message.role === "answered" || message.role === "failed" ? null : message.seq)}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                goToMessage(message.role === "question" || message.role === "answered" || message.role === "failed" ? null : message.seq);
              }}
            >
              <span>
                {message.role === "relay" ? <b className="threaded-hover-from">From {(message.fromThread ? store.getThread(message.fromThread)?.displayTitle : null) ?? "another thread"}</b> : null}
                {message.label ? <b className="threaded-hover-from">{message.label}</b> : null}
                {message.text}
                {message.attached ? <small className="threaded-hover-attached">{message.attached}</small> : null}
                {message.answer ? <b className="threaded-hover-answered"> → {message.answer}</b> : null}
              </span>
              {message.role === "question" ? <b className="threaded-hover-answer">Answer</b> : message.at === null ? null : (
                <time className="threaded-hover-message-time" data-threaded-tip={new Date(message.at).toLocaleString()}>
                  {ageLabel(message.at, Date.now())}
                </time>
              )}
            </p>
          ))}
          {queue.length ? (
            <div className="threaded-hover-queue">
              {queue.map((message) => (
                <p key={message.queuedId} className="threaded-hover-message" data-role="queued" data-failed={message.label === "Not sent" || undefined} data-threaded-tip={message.text}>
                  <span>
                    <b className="threaded-hover-from">{message.label}{message.sendAt ? ` ${new Date(message.sendAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : ""}</b>
                    {message.text}
                    {message.attached ? <small className="threaded-hover-attached">{message.attached}</small> : null}
                  </span>
                </p>
              ))}
            </div>
          ) : null}
        </div>
        </div>
      ) : null}
      {nowWord && !show("hoverComposer") ? <div className="threaded-hover-now threaded-status" data-tone={status.tone}>{nowWord}</div> : null}
      </>
    ),
    composer: (
      <>
      {show("hoverComposer") ? (
        <MiniComposer
          key={id}
          id={id}
          projectId={thread.projectId}
          title={thread.displayTitle}
          rows={readNumber(values, "hoverComposerRows")}
          details={
            <>
              {agentDetails}
              <span className="threaded-mini-now threaded-status" data-tone={status.tone}><ThreadStatus id={thread.id} tone={status.tone} />{nowWord ?? "Idle"}</span>
            </>
          }
          working={isWorking(thread)}
          onSent={() => {
            followsEnd.current = true;
            refreshMessages(id);
          }}
        />
      ) : null}
      </>
    ),
    ports: (
      <>
      {show("hoverPorts") && ports.length > 0 ? (
        <section className="threaded-hover-section">
          <h4>Ports</h4>
          <div className="threaded-hover-ports">
            {ports.map((item) => (
              <span key={item.port} className="threaded-hover-port">
                <button type="button" data-threaded-tip={`Open localhost:${item.port}`} onClick={() => navigate.openUrl(`http://localhost:${item.port}`)}>
                  :{item.port} <small>{item.name}</small>
                </button>
                {item.pid !== null ? (
                  <button type="button" aria-label={`Stop port ${item.port}`} data-threaded-tip="Stop" onClick={() => void rpc.call("port_stop", { id, port: item.port }).catch(() => undefined)}>
                    ✕
                  </button>
                ) : null}
              </span>
            ))}
          </div>
        </section>
      ) : null}
      </>
    ),
  };
  return createPortal(
    <div
      ref={node}
      className="threaded-hover"
      data-phase={show("phaseLines") ? "" : undefined}
      role="dialog"
      aria-label={thread.displayTitle}
      data-pinned={pin ? "" : undefined}
      data-over-pins={!pin && readBoolean(values, "hoverAbovePins") ? "" : undefined}
      style={{ ...(pin ? pinStyle(pin) : { left: toPixels(cardLeft(spot.edge, width, innerWidth)) }), width, "--threaded-hover-row": `${rowHeight}px`, "--threaded-hover-color": color ?? "var(--foreground)" } as CSSProperties}
      data-child={nested ? "" : undefined}
      onPointerEnter={pin ? undefined : hooks.enter}
      onPointerLeave={pin ? undefined : hooks.leave}
      onPointerDownCapture={pin ? raisePin : undefined}
      onFocusCapture={pin ? raisePin : undefined}
      onBlurCapture={
        pin
          ? undefined
          : () => {
              // Left the composer with the pointer already elsewhere: the card goes now.
              requestAnimationFrame(() => {
                if (node.current && !hooks.pointerOn() && !node.current.contains(document.activeElement)) hooks.leave();
              });
            }
      }
    >
      {pin ? <PinBar pin={pin} title={thread.displayTitle}>{actionsInBar ? cardRows.actions : null}</PinBar> : null}
      {rowOrder.filter((row) => !(actionsInBar && row === "actions")).map((row) => <Fragment key={row}>{cardRows[row]}</Fragment>)}
    </div>,
    pin ? pinLayer() : document.body,
  );
}

/** The hover card becomes a kept one where it stands. */
function keepCard(key: string, card: HTMLElement) {
  addPin(key, card);
  if (card.hasAttribute("data-child")) closeChild();
  else closeCard();
}

const noPlace = () => {};
const enterProjectCard = () => enterCard();
const leaveProjectCard = () => leaveCard();
/*
 * The pointer on a message's tooltip is still on the card the message is in. With a child card open that is the child
 * card (it may have come from a kept card, which nothing else holds), so the tooltip holds it as the card itself would.
 */
const enterTip = () => (child ? CHILD_HOOKS.enter() : enterCard());
const leaveTip = () => (onChild ? CHILD_HOOKS.leave() : leaveCard());
const closeProjectCard = () => closeCard();

export function HoverHost({ store, projects }: { store: Store<Thread>; projects: Context<readonly PluginSidebarProject[]> }) {
  const spot = useSyncExternalStore(subscribe, () => open);
  const childSpot = useSyncExternalStore(subscribeChild, () => child);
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
  const kept = [<MessageTipHost key="message-tip" active={tipsOn} hold={enterTip} release={leaveTip} />, ...keptCards];
  // One shape whether or not a hover card is open: a different one would remount every kept card.
  const project = spot?.id.startsWith(PROJECT_KEY) ? list.find((item) => item.id === spot.id.slice(PROJECT_KEY.length)) : undefined;
  const thread = spot && !spot.id.startsWith(PROJECT_KEY) ? store.getThread(spot.id) : undefined;
  const childThread = canHover && childSpot && !isPinnedKey(childSpot.id) ? store.getThread(childSpot.id) : undefined;
  return (
    <>
      {kept}
      {spot && project ? <ProjectCard key={project.id} project={project} left={toPixels(cardLeft(spot.edge, readNumber(values, "hoverWidth"), innerWidth))} rowTop={spot.rowTop} place={placeCard} onEnter={enterProjectCard} onLeave={leaveProjectCard} close={closeProjectCard} onPin={(card) => keepCard(spot.id, card)} /> : null}
      {spot && thread ? <Card store={store} thread={thread} projects={list} spot={spot} /> : null}
      {childThread && childSpot ? <Card key="child" store={store} thread={childThread} projects={list} spot={childSpot} nested /> : null}
    </>
  );
}
