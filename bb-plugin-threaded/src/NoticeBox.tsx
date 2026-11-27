// The notifications box beside the search box: a bell with an unseen count that opens a windowed list of the whole history.
import { openMessage } from "./Hover";
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Markdown, experimental_useSidebarThreads, useBbNavigate, useRealtime, useRpc, useSettings } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { aimsAtCard, startGlide } from "./hoverInfo";
import { CrumbRow, LiveTitle } from "./hoverParts";
import { BellIcon } from "./PanelIcons";
import { ageLabel, titleColors } from "./layout";
import { store, useThread } from "./threads";
import { EMPTY_HEAD, NOTICES_CHANNEL, NOTICE_CHUNK, noticeAt, type Notice, type NoticeChange, type NoticeHead, plainNotice } from "./notices";
import { readBoolean, readNumber, readText } from "./shared";

const ROW_ONE = 30;
const ROW_TWO = 52;
/** Room around the rows, inside the box. */
const BOX_PAD = 5;
/** The margin between the box and the far side of the dock. */
const BOX_GAP = 4;
/** A little past the CSS transition, in case its end event never comes. */
const CLOSE_WAIT = 240;
const OVERSCAN = 2;
const TIP_DELAY = 150;
const TIP_CLOSE = 160;
/** How long a move heading for the open tooltip holds it before the row under the pointer takes over. */
const TIP_SWITCH = 130;
const TIP_MARGIN = 8;
/** The arrow keeps clear of the tooltip's corners. */
const ARROW_INSET = 16;
const MAX_CRUMB_PARENTS = 3;

let head: NoticeHead = EMPTY_HEAD;
const chunks = new Map<number, Notice[]>();
const loading = new Set<number>();
let version = 0;
let boxOpen = false;
const listeners = new Set<() => void>();
const bump = () => {
  version += 1;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const useVersion = () => useSyncExternalStore(subscribe, () => version);

function noticeOn(position: number) {
  const spot = noticeAt(head, position);
  return spot ? chunks.get(spot.chunk)?.[spot.index] : undefined;
}

function take(change: NoticeChange) {
  head = change.head;
  if (change.kind === "new") {
    const held = chunks.get(head.chunk);
    if (held) {
      if (!held.some((item) => item.id === change.notice.id)) chunks.set(head.chunk, [...held, change.notice]);
    } else if ((head.total - 1) % NOTICE_CHUNK === 0) chunks.set(head.chunk, [change.notice]);
  }
  bump();
}

type Tip = { notice: Notice; rowTop: number; rowMiddle: number; left: number; width: number };

// Outside the list, so opening or switching the tooltip renders no row.
let tipNow: Tip | null = null;
const tipListeners = new Set<() => void>();
const setTip = (next: Tip | null) => {
  if (next === tipNow) return;
  tipNow = next;
  tipListeners.forEach((listener) => listener());
};
const closeTip = () => setTip(null);

type NoticeRpc = ReturnType<typeof useRpc<typeof rpcContract>>;
/** Long enough for a usual lookup; past it the thread opens at its end rather than keep the click waiting. */
const JUMP_WAIT = 500;
const noticeSeqs = new Map<string, Promise<number | null>>();
/** A notification carries no message of its own, so its time finds it. Asked once per notification. */
function noticeSeq(rpc: NoticeRpc, notice: Notice): Promise<number | null> {
  const known = noticeSeqs.get(notice.id);
  if (known) return known;
  const asked = rpc.call("notice_seq", { threadId: notice.threadId!, at: notice.at }).catch(() => {
    noticeSeqs.delete(notice.id);
    return null;
  });
  noticeSeqs.set(notice.id, asked);
  return asked;
}
async function openNoticeAt(rpc: NoticeRpc, toThread: (id: string) => void, notice: Notice | undefined) {
  const threadId = notice?.threadId;
  if (!notice || !threadId || !store.getThread(threadId)) return;
  setTip(null);
  const seq = await Promise.race([noticeSeq(rpc, notice), new Promise<null>((done) => setTimeout(() => done(null), JUMP_WAIT))]);
  if (seq === null) toThread(threadId);
  else openMessage(threadId, `#msg=${seq}`, toThread);
}
const subscribeTip = (listener: () => void) => {
  tipListeners.add(listener);
  return () => void tipListeners.delete(listener);
};

/** project — parents — thread, as on a hover card. Its clicks are its own, so a row under it does not also navigate. */
function NoticeCrumbs({ threadId, go }: { threadId: string; go: (id: string) => void }) {
  const { projects } = experimental_useSidebarThreads();
  const { values } = useSettings();
  const thread = useThread(threadId);
  if (!thread) return null;
  const colors = store.getSaved().projects.colors;
  const color = colors[thread.projectId] ?? titleColors(projects, colors).get(thread.projectId);
  return (
    <div className="threaded-notice-crumbs" style={{ "--threaded-hover-color": color ?? "var(--foreground)" } as CSSProperties} onClick={(event) => event.stopPropagation()}>
      <CrumbRow
        project={projects.find((item) => item.id === thread.projectId)}
        threadId={threadId}
        maxParents={MAX_CRUMB_PARENTS}
        go={go}
        phase={readBoolean(values, "phaseLines")}
        icons={readBoolean(values, "projectIcons")}
      />
    </div>
  );
}

const NoticeTip = memo(function NoticeTip({ tip, onEnter, onLeave, close }: { tip: Tip; onEnter: () => void; onLeave: () => void; close: () => void }) {
  const { values } = useSettings();
  const navigate = useBbNavigate();
  const rpc = useRpc<typeof rpcContract>();
  const node = useRef<HTMLDivElement>(null);
  const { notice } = tip;
  useLayoutEffect(() => {
    const box = node.current;
    if (!box) return;
    const height = box.offsetHeight;
    const y = Math.max(TIP_MARGIN, Math.min(tip.rowTop, innerHeight - height - TIP_MARGIN));
    box.style.setProperty("--threaded-notice-tip-y", `${y}px`);
    // The arrow stays on the row even when the tooltip had to move up to fit.
    box.style.setProperty("--threaded-notice-tip-arrow", `${Math.max(ARROW_INSET, Math.min(tip.rowMiddle - y, height - ARROW_INSET))}px`);
    box.dataset.ready = "";
  });
  // From its second place on, it glides like a hover card.
  useEffect(() => (node.current ? startGlide(node.current) : undefined), []);
  const thread = notice.threadId ? store.getThread(notice.threadId) : undefined;
  const go = (id: string) => {
    close();
    navigate.toThread(id);
  };
  const source = thread ? null : notice.threadId ? "From a thread that no longer exists" : "From BB";
  return createPortal(
    <div
      ref={node}
      className="threaded-notice-tip"
      role="tooltip"
      data-timeline-row-id="threaded-notice:0"
      style={{ left: tip.left, width: tip.width, "--threaded-hover-row": `${readNumber(values, "rowHeight")}px` } as CSSProperties}
      onPointerEnter={onEnter}
      onPointerLeave={onLeave}
    >
      <div className="threaded-notice-tip-scroll">
      {thread ? <NoticeCrumbs threadId={thread.id} go={go} /> : <div className="threaded-notice-source">{source}</div>}
      <div
        className="threaded-notice-tip-body"
        data-opens={thread ? "" : undefined}
        onClick={(event) => {
          // A link in the text, or text being selected, keeps its own meaning.
          if ((event.target as Element).closest("a") || getSelection()?.toString()) return;
          void openNoticeAt(rpc, navigate.toThread, notice);
        }}
      >
        {thread ? null : <b>{notice.title}</b>}
        {notice.body ? <Markdown content={notice.body} /> : null}
        <time dateTime={new Date(notice.at).toISOString()}>{new Date(notice.at).toLocaleString()}</time>
      </div>
      </div>
    </div>,
    document.body,
  );
});

const NoticeTipHost = memo(function NoticeTipHost({ onEnter, onLeave }: { onEnter: () => void; onLeave: () => void }) {
  const tip = useSyncExternalStore(subscribeTip, () => tipNow);
  return tip ? <NoticeTip tip={tip} onEnter={onEnter} onLeave={onLeave} close={closeTip} /> : null;
});

function NoticeList() {
  const rpc = useRpc<typeof rpcContract>();
  const navigate = useBbNavigate();
  const { values } = useSettings();
  const two = readBoolean(values, "noticesTwoRows");
  const tipWidth = readNumber(values, "noticesTipWidth");
  const ROW = two ? ROW_TWO : ROW_ONE;
  const rowsShown = readNumber(values, "noticesRows");
  useVersion();
  const [top, setTop] = useState(0);
  const timer = useRef(0);
  const hovered = useRef<string | null>(null);
  const overRow = useRef<HTMLElement | null>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const closing = useRef(false);
  const first = Math.max(0, Math.floor(top / ROW) - OVERSCAN);
  const last = Math.min(head.total, Math.ceil(top / ROW) + rowsShown + OVERSCAN);
  const shown: { position: number; notice: Notice | undefined }[] = [];
  for (let position = first; position < last; position += 1) shown.push({ position, notice: noticeOn(position) });
  const missing = [...new Set(shown.filter((row) => !row.notice).map((row) => noticeAt(head, row.position)?.chunk).filter((chunk) => chunk !== undefined))].join(",");
  useEffect(() => {
    if (!missing) return;
    let live = true;
    const timers: number[] = [];
    // A chunk that fails is asked for once more a little later, so its rows do not stay blank until a scroll.
    const ask = (chunk: number, retry: boolean) => {
      if (loading.has(chunk)) return;
      loading.add(chunk);
      rpc
        .call("notices_chunk", { chunk })
        .then((items) => {
          chunks.set(chunk, items);
          bump();
        })
        .catch(() => {
          if (retry && live) timers.push(window.setTimeout(() => ask(chunk, false), CHUNK_RETRY_MS));
        })
        .finally(() => loading.delete(chunk));
    };
    for (const chunk of missing.split(",").map(Number)) ask(chunk, true);
    return () => {
      live = false;
      timers.forEach(clearTimeout);
    };
  }, [missing, rpc]);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      setTip(null);
    },
    [],
  );
  const stopTimer = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = 0;
    closing.current = false;
  }, []);
  const closeSoon = useCallback(() => {
    stopTimer();
    hovered.current = null;
    closing.current = true;
    timer.current = window.setTimeout(() => {
      stopTimer();
      setTip(null);
    }, TIP_CLOSE);
  }, [stopTimer]);
  /** Opens on whichever row the pointer is on by now. */
  const showTip = () => {
    stopTimer();
    const row = overRow.current;
    const notice = row?.isConnected ? noticeOn(Number(row.dataset.noticePosition)) : undefined;
    if (!row || !notice) return;
    const edge = (row.closest("[data-collapsible]") ?? row).getBoundingClientRect().right;
    const width = Math.min(tipWidth, innerWidth - TIP_MARGIN * 2);
    // Ready before the click.
    if (notice.threadId && store.getThread(notice.threadId)) void noticeSeq(rpc, notice);
    const box = row.getBoundingClientRect();
    setTip({ notice, rowTop: box.top, rowMiddle: box.top + box.height / 2, left: Math.max(TIP_MARGIN, Math.min(edge + TIP_MARGIN, innerWidth - width - TIP_MARGIN)), width });
  };
  const onOver = (event: ReactPointerEvent<HTMLDivElement>) => {
    const from = pointer.current;
    const to = { x: event.clientX, y: event.clientY };
    pointer.current = to;
    const row = (event.target as Element).closest<HTMLElement>("[data-notice-position]");
    if (!row) return;
    const notice = noticeOn(Number(row.dataset.noticePosition));
    if (!notice || hovered.current === notice.id) return;
    hovered.current = notice.id;
    overRow.current = row;
    if (closing.current) stopTimer();
    if (!tipNow) {
      stopTimer();
      timer.current = window.setTimeout(showTip, TIP_DELAY);
      return;
    }
    if (tipNow.notice.id === notice.id) return stopTimer();
    const card = document.querySelector(".threaded-notice-tip")?.getBoundingClientRect();
    if (from && card && aimsAtCard(from, to, card)) {
      // Not restarted by the next row, so a long move still switches.
      if (!timer.current) timer.current = window.setTimeout(showTip, TIP_SWITCH);
      return;
    }
    showTip();
  };
  const goTo = (id: string) => {
    setTip(null);
    navigate.toThread(id);
  };
  const openNotice = (notice: Notice | undefined) => {
    // A tooltip still on its delay must not open over the thread just opened.
    stopTimer();
    void openNoticeAt(rpc, navigate.toThread, notice);
  };
  const now = Date.now();
  return (
    <div className="threaded-notices" role="list" aria-label="Notifications" style={{ height: rowsShown * ROW + BOX_PAD * 2 }} onScroll={(event) => setTop(event.currentTarget.scrollTop)} onPointerOver={onOver} onPointerLeave={closeSoon}>
      {head.total === 0 ? <div className="threaded-notices-empty">No notifications yet</div> : null}
      <div style={{ height: head.total * ROW + BOX_PAD * 2 }}>
        {shown.map(({ position, notice }) => (
          <div
            key={notice?.id ?? `row:${position}`}
            role="listitem"
            tabIndex={0}
            className="threaded-notice"
            data-two={two || undefined}
            data-notice-position={position}
            style={{ top: BOX_PAD + position * ROW, height: ROW }}
            onClick={() => openNotice(notice)}
            onKeyDown={(event) => {
              if (event.key === "Enter") openNotice(notice);
            }}
          >
            {two ? (
              <>
                {notice?.threadId && store.getThread(notice.threadId) ? <NoticeCrumbs threadId={notice.threadId} go={goTo} /> : <span className="threaded-notice-title">{notice?.title ?? ""}</span>}
                <span className="threaded-notice-line">
                  <span className="threaded-notice-body">{plainNotice(notice?.body ?? "")}</span>
                  {notice ? <time data-threaded-at={notice.at}>{ageLabel(notice.at, now)}</time> : null}
                </span>
              </>
            ) : (
              <>
                <span className="threaded-notice-title">{notice?.threadId ? <LiveTitle id={notice.threadId} fallback={notice.title ?? ""} /> : notice?.title ?? ""}</span>
                {notice?.body ? <span className="threaded-notice-body">{plainNotice(notice.body)}</span> : <span className="threaded-notice-rest" />}
                {notice ? <time data-threaded-at={notice.at}>{ageLabel(notice.at, now)}</time> : null}
              </>
            )}
          </div>
        ))}
      </div>
      <NoticeTipHost onEnter={stopTimer} onLeave={closeSoon} />
    </div>
  );
}

function NoticeBell({ open, toggle }: { open: boolean; toggle: () => void }) {
  useVersion();
  const unseen = open ? 0 : head.unseen;
  return (
    <button type="button" className="threaded-notice-bell" aria-expanded={open} aria-label={unseen ? `Notifications, ${unseen} unseen` : "Notifications"} data-threaded-tip="Notifications" onClick={toggle}>
      <BellIcon />
      {unseen ? <i>{unseen > 99 ? "99+" : unseen}</i> : null}
    </button>
  );
}

/** The last known open state, so a remount draws the box at once. Saved in plugin storage, like folds. */
let openNow: boolean | null = null;

/** How long a failed notifications chunk waits before it is asked for again. */
const CHUNK_RETRY_MS = 1500;

export function NoticeDock({ at, search, on }: { at: "top" | "bottom"; search: ReactNode; on: boolean }) {
  const rpc = useRpc<typeof rpcContract>();
  const [open, setOpen] = useState(openNow ?? false);
  // A box brought back on load appears in place; only a click animates it.
  const [instant, setInstant] = useState(openNow === true);
  useEffect(() => {
    if (!on) return;
    let live = true;
    rpc.call("notices_head", {}).then(({ open: saved, ...next }) => {
      if (!live) return;
      head = next;
      bump();
      if (openNow !== null) return;
      openNow = saved;
      if (saved) {
        setInstant(true);
        setOpen(true);
      }
    }, () => undefined);
    return () => {
      live = false;
    };
  }, [on, rpc]);
  useRealtime(NOTICES_CHANNEL, (payload) => {
    const change = payload as NoticeChange;
    take(change);
    if (boxOpen && change.kind === "new") void rpc.call("notices_seen", {}).catch(() => undefined);
  });
  useEffect(() => {
    boxOpen = open;
    if (open && head.unseen > 0) void rpc.call("notices_seen", {}).catch(() => undefined);
    return () => {
      boxOpen = false;
    };
  }, [open, rpc]);
  const shown = on && open;
  const { values } = useSettings();
  const surface = readText(values, "noticesColor");
  const openHeight = readNumber(values, "noticesRows") * (readBoolean(values, "noticesTwoRows") ? ROW_TWO : ROW_ONE) + BOX_PAD * 2 + BOX_GAP;
  // The list stays mounted while it folds shut.
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    if (shown) {
      setClosing(true);
      return;
    }
    if (!closing) return;
    const timer = window.setTimeout(() => setClosing(false), CLOSE_WAIT);
    return () => clearTimeout(timer);
  }, [shown, closing]);
  const list = shown || closing ? (
    <div
      className="threaded-notices-fold"
      data-closing={shown ? undefined : ""}
      data-instant={instant ? "" : undefined}
      style={{ "--threaded-notices-open": `${openHeight}px` } as CSSProperties}
      onTransitionEnd={(event) => {
        if (!shown && event.target === event.currentTarget) setClosing(false);
      }}
    >
      <div className="threaded-notices-clip">
        <NoticeList />
      </div>
    </div>
  ) : null;
  return (
    <div className="threaded-dock" data-place={at} data-open={shown || undefined} style={surface ? ({ "--threaded-notices-color": surface } as CSSProperties) : undefined}>
      {at === "bottom" ? list : null}
      <div className="threaded-dock-row">
        {search}
        {on ? <NoticeBell open={shown} toggle={() => {
          const next = !open;
          openNow = next;
          setInstant(false);
          setOpen(next);
          void rpc.call("notices_open", { open: next }).catch(() => undefined);
        }} /> : null}
      </div>
      {at === "top" ? list : null}
    </div>
  );
}
