import { useTooltips } from "./tooltip";
import { demoThreads, getDemoUntil, subscribeDemo } from "./demo";
import { attachAges } from "./ages";
import { applyFinished, FINISHED_CHANNEL, markFinished, type Finished, type FinishedChange } from "./finished";
import { applyWorkedPush, markWorked, WORKED_CHANNEL, type Worked, type WorkedPush } from "./worked";
import { PHASE_KEYS, applyPhaseValues } from "./phaseLook";
import { createContext, memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode, type SyntheticEvent } from "react";
import { flushSync } from "react-dom";
import {
  experimental_ThreadActionsContextMenu as ThreadMenu,
  experimental_useSidebarThreadSplit as useThreadSplit,
  experimental_useSidebarThreads,
  useRealtime,
  useRpc,
  useSettings,
  type PluginSidebarThread,
  type PluginThreadListProps,
} from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { attachDrag } from "./drag";
import { changeOf, resolveDrop, stepDrop, type Drop, type DropContext } from "./drop";
import { ProjectMenu, openProjectMenu } from "./ProjectMenu";
import { CleanNoteHost, HoverHost, attachChildHover, attachHover, rowActions } from "./Hover";
import { CountsOn, NamesOn, SmallCapsOn, NeedsTitleOn, SuperTitleOn, GuideLines, IconsOn, Header, Row, Stub, UNSEEN, sectionTitle, type Toggle, GuidePaintOf } from "./Items";
import { attachFade } from "./fade";
import { attachProjectActivity } from "./projectActivity";
import { createGuidePaint, derivePaint, guidePaint, livePaths } from "./guides";
import { attachPhaseSync, syncPhase } from "./phase";
import { textLook, type TextLook } from "./typography";
import { searchIds } from "./search";
import { SearchSlot, useSearch } from "./SearchBox";
import { CapThumb, CappedRun, useRange } from "./Capped";
import { capChain, capHeightFor, flowSegments, foldRun, makeFlow, subFlow, topOf } from "./flow";
import { collapse, expand, resizeBox, slideBox } from "./foldMotion";
import { setSpinnerStyle } from "./Spinner";
import { keepsOpen, isFolded, buildLayout, hiddenActiveMarks, sectionOf, threadFoldKey, type Item } from "./layout";
import { CHANNEL, DRAG_KINDS, DRAG_SETTINGS, type DragKind, FULL_EXTRA, SETTINGS, readBoolean, readText, readChoice, readNumber, type ActiveSort, type Change, LIMITS_CHANNEL, PORTS_CHANNEL, type LimitChange, type PortChange } from "./shared";
import { ATTENTION_KINDS, isWorking, restsSettled, type AttentionKind } from "./store";
import { readCardOff } from "./cardLayout";
import { store } from "./threads";
import { JUMP_ROWS, gapNav, keptIndexes } from "./window";
import { setPanelOpen } from "./Panel";

export { store };
// Automated pages only: the budget probes read the store from here.
if (navigator.webdriver) (window as unknown as { __threaded: unknown }).__threaded = store;

/** Moves the open thread's highlight by hand, so a switch renders no row. React's next render of a row agrees with it. */
function attachActivePaint(list: HTMLElement) {
  const paint = (id: string | null, on: boolean) => {
    if (id === null) return;
    const row = list.querySelectorAll<HTMLElement>(`.threaded-row[data-threaded-id="${CSS.escape(id)}"]`);
    // A thread can have more than one row: a Super Pin's own and its greyed one, or its Needs You row and its own.
    for (const item of row) {
      const link = item.querySelector(":scope > .threaded-link");
      if (on) {
        item.setAttribute("data-active", "true");
        link?.setAttribute("aria-current", "page");
      } else {
        item.removeAttribute("data-active");
        link?.removeAttribute("aria-current");
      }
    }
  };
  let shown = store.getActive();
  return store.subscribeActive(() => {
    const next = store.getActive();
    paint(shown, false);
    paint(next, true);
    shown = next;
  });
}

const LIST = ".threaded-list[data-threaded-main]";
/** The rule for `hiddenActiveMarks`: the open-row highlight at half its strength. */
function activeWithinCss({ rows, headers }: { rows: string[]; headers: string[] }) {
  const targets = [
    ...rows.map((id) => `${LIST} .threaded-row:not(.threaded-stub)[data-threaded-id="${CSS.escape(id)}"]`),
    ...headers.map((key) => `${LIST} .threaded-item[data-threaded-key="${CSS.escape(key)}"] > .threaded-header`),
  ];
  if (targets.length === 0) return "";
  return `${targets.join(",")} { background: color-mix(in srgb, var(--threaded-row-active-color, currentColor) calc(var(--threaded-row-active-alpha, 10%) * 0.5), transparent); }`;
}

/** How long the first draw waits for the saved state and settings before drawing without them. */
const FIRST_DRAW_WAIT = 1200;
const NO_ITEMS: readonly Item[] = [];

/** Loads the saved state once and follows other windows' changes. */
function useSavedState() {
  const rpc = useRpc<typeof rpcContract>();
  useEffect(() => {
    let live = true;
    let timer = 0;
    // A failed load draws without the saved state and asks again, later each time; drags wait until it arrives.
    const ask = (attempt: number) =>
      rpc.call("state", {}).then(
        (state) => {
          if (live) store.load(state);
        },
        () => {
          if (!live) return;
          store.markLoaded();
          timer = window.setTimeout(() => ask(attempt + 1), Math.min(30_000, 1000 * 2 ** attempt));
        },
      );
    ask(0);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [rpc]);
  useRealtime(CHANNEL, (payload) => store.apply(payload as Change));
  useRealtime(LIMITS_CHANNEL, (payload) => store.applyLimit(payload as LimitChange));
  useRealtime(PORTS_CHANNEL, (payload) => store.applyPorts(payload as PortChange));
  return useCallback<Toggle>(
    (key, foldedByDefault, folded) => {
      // A saved key means "differs from the default".
      void store.fold(key, !folded !== foldedByDefault, (foldKey, on) => rpc.call("fold", { key: foldKey, on }));
    },
    [rpc],
  );
}

// Split so the build does not read the event name as a utility class.
const WINDOW_SIZE = "re" + "size";

const projectOf = (id: string) => store.getThread(id)?.projectId;

const workingNow = (id: string) => {
  const thread = store.getThread(id);
  return !!thread && isWorking(thread);
};

const edgeStyle = (item: Item) => ("edge" in item && item.edge ? ({ "--threaded-edge": item.edge } as CSSProperties) : undefined);

const edgeLive = (item: Item) => "edgeLive" in item && item.edgeLive;

const guideFor = (item: Item) => {
  if (item.kind === "needsRow") return <GuideLines itemKey={item.key} depth={1} />;
  return (item.kind === "row" || item.kind === "stub") && item.depth >= 1 ? <GuideLines itemKey={item.key} depth={item.depth} rails={item.rails} more={item.more} opens={item.opens} /> : null;
};

const rowUnder = (event: SyntheticEvent) => (event.target as Element).closest?.("[data-threaded-id]")?.getAttribute("data-threaded-id") ?? null;

type SplitAim = { aim: (id: string) => void; onPointerDown: ReturnType<typeof useThreadSplit>["splitProps"]["onPointerDown"] };

/** bb's split handle for the row under the pointer. Renders nothing, so a click renders only this. */
function SplitHandle({ initialId, handle }: { initialId: string; handle: { current: SplitAim | null } }) {
  const [id, setId] = useState(initialId);
  const { splitProps } = useThreadSplit(id);
  handle.current = {
    aim: (next) => {
      if (next !== id) flushSync(() => setId(next));
    },
    onPointerDown: splitProps.onPointerDown,
  };
  return null;
}

/**
 * One menu and one split handle for the whole list, pointed at the row under the pointer just before bb's handler
 * runs. Per row they were most of a row's mount cost. The menu's target moves only on a right click, so a status
 * change, a scroll or a plain click never renders the menu.
 */
function Interactions({ children }: { children: ReactNode }) {
  const rpc = useRpc<typeof rpcContract>();
  const hideProject = useCallback(
    (projectId: string) => {
      store.apply({ kind: "omitted", ids: [...new Set([...store.getSaved().projects.omitted, projectId])] });
      rpc.call("omit", { projectId, on: true }).catch(() => rpc.call("state", {}).then(store.load, () => undefined));
    },
    [rpc],
  );
  const [target, setTarget] = useState<PluginSidebarThread | null>(null);
  // Until the first right click the menu is closed, so any thread will do; the last one seen if the store empties
  // before this unmounts (it mounts only once a thread is there).
  const lastThread = useRef<PluginSidebarThread | null>(null);
  const thread = (target ?? (store.threads().next().value as PluginSidebarThread | undefined) ?? lastThread.current) as PluginSidebarThread;
  lastThread.current = thread;
  const split = useRef<SplitAim | null>(null);
  const aimMenu = (id: string) => {
    const next = store.getThread(id) ?? null;
    if (next !== target) flushSync(() => setTarget(next));
  };
  const menuThread = useMemo(() => ({ ...thread, environment: thread.environment?.id ? { id: thread.environment.id, path: thread.environment.path } : null }), [thread]);
  return (
    <div
      className="threaded-frame"
      onContextMenuCapture={(event) => {
        const id = rowUnder(event);
        // React gathered this event's handlers before this runs, so `disabled` would come a click late: stop it instead.
        if (id === null) {
          event.preventDefault();
          event.stopPropagation();
          openProjectMenu(event.target as Element, event.clientX, event.clientY);
          return;
        }
        aimMenu(id);
      }}
      onPointerDownCapture={(event) => {
        if (event.button !== 0 || !(event.target as Element).closest?.("a[data-sidebar-thread-id]")) return;
        const id = rowUnder(event);
        if (id === null) return;
        split.current?.aim(id);
        split.current?.onPointerDown?.(event);
      }}
    >
      <SplitHandle initialId={thread.id} handle={split} />
      <ProjectMenu hide={hideProject} />
      <ThreadMenu thread={menuThread}>
        {/* The menu's trigger hands its handlers to its child, so the child must be an element. */}
        <div className="threaded-trigger">{children}</div>
      </ThreadMenu>
    </div>
  );
}

/** The mounted rows. Holds the scroll range, so scrolling renders this and the rows entering, nothing above it. */
type LookProps = { rowButtons: boolean; fade: number; itemHeight: number; indent: number; guides: boolean; phase: boolean; motion: boolean; stick: boolean; text: TextLook; capView: number; capPixels: number; childView: number; childPixels: number; full: boolean; hover: boolean };

/**
 * The sidebar's list, or a part of it in a hover card. Both draw rows, sections, caps, guides and folds the same way;
 * only the sidebar takes drag, keys, row buttons, hover cards and bb's jump keys. A card list sets `cardGo` and `maxHeight`.
 */
const Windowed = memo(function Windowed({ rowButtons, fade, items, itemHeight, indent, guides, phase, motion, stick, text, searching, capView, capPixels, childView, childPixels, sort, full, hover, toggle: saveToggle, onNavigate, cardGo, maxHeight = 0, lead }: LookProps & { lead?: "section" | "children"; items: readonly Item[]; searching: boolean; sort: ActiveSort; toggle: Toggle; onNavigate: () => void; cardGo?: (id: string) => void; maxHeight?: number }) {
  const inCard = cardGo !== undefined;
  // A card's lines are its own: the sidebar's paint is replaced whole on every update.
  const paints = useMemo(() => (inCard ? createGuidePaint() : guidePaint), [inCard]);
  const rpc = useRpc<typeof rpcContract>();
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const [screen, setScreen] = useState(() => window.innerHeight);
  useEffect(() => {
    if (!capView && !childView) return;
    const onResize = () => setScreen(window.innerHeight);
    onResize();
    window.addEventListener(WINDOW_SIZE, onResize);
    return () => window.removeEventListener(WINDOW_SIZE, onResize);
  }, [capView, childView]);
  const capHeight = capHeightFor(capView, capPixels, screen, itemHeight);
  const childHeight = capHeightFor(childView, childPixels, screen, itemHeight);
  const flow = useMemo(() => makeFlow(items, itemHeight, capHeight, childHeight, lead), [items, itemHeight, capHeight, childHeight, lead]);
  const { from, to } = useRange(scroller, itemHeight, items.length, flow);
  const indexOf = useMemo(() => {
    const map = new Map<string, number>();
    items.forEach((item, index) => {
      if (item.kind === "row") map.set(item.id, index);
    });
    return map;
  }, [items]);
  // Null while the open thread is inside the range, so a switch between mounted rows does not render the window.
  // One document listener for the page: the sidebar's. Card lists and hover cards are only ever open beside it.
  useEffect(() => (inCard ? undefined : attachPhaseSync(document)), [inCard]);
  useLayoutEffect(() => (fade > 0 && !inCard ? attachFade(store, fade) : undefined), [fade, inCard]);
  useLayoutEffect(() => (scroller ? attachActivePaint(scroller) : undefined), [scroller]);
  // The open thread folded out of view: its shown ancestors, or the folded header above it, get a fainter highlight.
  // One small stylesheet rather than row renders, so a switch still wakes no row and rows scrolled in later match.
  const activeSheet = useRef<HTMLStyleElement | null>(null);
  useLayoutEffect(() => {
    if (inCard) return;
    const sheet = document.createElement("style");
    document.head.append(sheet);
    activeSheet.current = sheet;
    return () => {
      activeSheet.current = null;
      sheet.remove();
    };
  }, [inCard]);
  useLayoutEffect(() => {
    const sheet = activeSheet.current;
    if (!sheet) return;
    // Written only when the rule changes: a new text restyles the page.
    const write = () => {
      const text = activeWithinCss(hiddenActiveMarks(items, store.getActive(), store.getThread, store.getSaved().settled, store.getSaved().filed));
      if (sheet.textContent !== text) sheet.textContent = text;
    };
    write();
    return store.subscribeActive(write);
  }, [items, inCard]);
  const keptActive = useSyncExternalStore(store.subscribeActive, () => {
    const id = inCard ? null : store.getActive();
    const index = id === null ? undefined : indexOf.get(id);
    return index === undefined || (index >= from && index < to) ? null : id;
  });
  const kept = useMemo(() => keptIndexes(items, keptActive, from), [items, keptActive, from]);
  const parts = useMemo(() => flowSegments(flow, from, to, kept), [flow, from, to, kept]);

  const reveal = useCallback(
    (id: string) => {
      const index = indexOf.get(id);
      if (index === undefined || !scroller) return;
      const chain = capChain(flow, index);
      scroller.scrollTop = Math.max(0, topOf(flow, index) - itemHeight * (chain.length ? 2 : 1));
      if (!chain.length) return;
      // A box may mount only after the scroll around it.
      const inside = () => {
        for (const cap of chain) {
          const box = scroller.querySelector(`[data-threaded-cap="${cap.from}"] > .threaded-capped-scroll`);
          if (box) box.scrollTop = Math.max(0, topOf(subFlow(cap, itemHeight), index - cap.from) - itemHeight);
        }
      };
      inside();
      requestAnimationFrame(inside);
    },
    [scroller, itemHeight, indexOf, flow],
  );

  const jumpRows = useMemo(() => {
    const ids = new Set<string>();
    if (inCard) return ids;
    for (const item of items) {
      if (item.kind !== "row") continue;
      ids.add(item.id);
      if (ids.size === JUMP_ROWS) break;
    }
    return ids;
  }, [items, inCard]);

  // Read at drop time, so the listeners stay put while the items change.
  const values = useSettings().values;
  const latest = useRef({ items, itemHeight, sort, hover, values, flow });
  latest.current = { items, itemHeight, sort, hover, values, flow };

  const opening = useRef<string | null>(null);
  const closing = useRef(new Set<string>());
  // Read when a fold is clicked, so the callback, and every row and header holding it, stays the same object:
  // the scroller arrives a render after the first draw, and a new callback then re-rendered every row.
  const foldWith = useRef({ motion, scroller, saveToggle, maxHeight });
  foldWith.current = { motion, scroller, saveToggle, maxHeight };
  const toggle = useCallback<Toggle>(
    (key, foldedByDefault, folded) => {
      const { motion, scroller, saveToggle, maxHeight } = foldWith.current;
      // A thread shown alone under its folded project: open the project, and the thread unless it is open already.
      const lone = latest.current.items.find((item) => item.kind === "row" && item.foldKey === key);
      if (lone?.kind === "row" && lone.alone) {
        opening.current = key;
        saveToggle(lone.alone, false, true);
        if (isFolded(new Set(store.getSaved().folds), key, foldedByDefault)) saveToggle(key, foldedByDefault, true);
        return;
      }
      if (!motion || !scroller) return saveToggle(key, foldedByDefault, folded);
      if (folded) {
        opening.current = key;
        return saveToggle(key, foldedByDefault, folded);
      }
      if (closing.current.has(key)) return;
      const current = latest.current.items;
      const index = current.findIndex((item) => "foldKey" in item && item.foldKey === key);
      if (index < 0) return saveToggle(key, foldedByDefault, folded);
      closing.current.add(key);
      const run = foldRun(current, index);
      // A card's list is as tall as its rows: it shrinks with them instead of dropping at the end.
      const shown = latest.current.flow;
      const resizing = inCard ? resizeBox(scroller, scroller.offsetHeight, Math.min(maxHeight, topOf(shown, current.length) - (topOf(shown, run.to) - topOf(shown, run.from)))) : null;
      collapse(scroller, run, () => {
        closing.current.delete(key);
        saveToggle(key, foldedByDefault, folded);
        requestAnimationFrame(() => resizing?.cancel());
      });
    },
    [inCard],
  );
  const shownHeight = useRef(0);
  useLayoutEffect(() => {
    const key = opening.current;
    const height = Math.min(maxHeight, topOf(flow, items.length));
    const before = shownHeight.current;
    shownHeight.current = height;
    if (!key || !scroller) return;
    opening.current = null;
    const index = items.findIndex((item) => "foldKey" in item && item.foldKey === key);
    if (index < 0) return;
    expand(scroller, foldRun(items, index));
    if (inCard) resizeBox(scroller, before, height)?.finished.then((done) => done.cancel(), () => undefined);
  }, [items, scroller]);
  useEffect(() => {
    // A card's list: its rows open child cards beside the card, when hover cards are on.
    if (scroller && inCard) return attachChildHover(scroller, () => (latest.current.hover && readBoolean(latest.current.values, "hoverChildCards") ? readNumber(latest.current.values, "hoverDelay") : null));
    if (!scroller || inCard) return;
    const context = (): DropContext => {
      const saved = store.getSaved();
      const isSettled = (id: string) => {
        const thread = store.getThread(id);
        return thread !== undefined && restsSettled(thread, saved.settled);
      };
      return { thread: (id) => store.getThread(id), isSettled, settled: saved.settled, filed: saved.filed ?? {}, order: saved.order ?? {}, superPins: store.superOn() ? saved.superPins : [], projectOrder: saved.projects.order, off: dragOff(latest.current.values), manual: latest.current.sort === "manual", sortName: SETTINGS.activeSort.experimental_optionLabels[latest.current.sort] };
    };
    const commit = (drop: Drop) => {
      if (drop.effects.length === 0) return;
      const now = Date.now();
      for (const effect of drop.effects) {
        const change = changeOf(effect, now);
        if (change) store.apply(change);
      }
      rpc.call("move", { effects: drop.effects }).catch(() => rpc.call("state", {}).then(store.load, () => undefined));
    };
    const detach = attachDrag(scroller, {
      items: () => latest.current.items,
      ready: store.hasSaved,
      itemHeight: () => latest.current.itemHeight,
      resolve: (from, over, fraction, across) => resolveDrop(latest.current.items, from, over, fraction, context(), across),
      commit,
    });
    const onKey = (event: KeyboardEvent) => {
      if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown") || "searching" in scroller.dataset || !store.hasSaved()) return;
      const id = (event.target as Element).closest?.("[data-threaded-id]")?.getAttribute("data-threaded-id");
      const from = latest.current.items.findIndex((item) => (item.kind === "row" || item.kind === "stub") && item.id === id);
      const drop = from < 0 ? null : stepDrop(latest.current.items, from, event.key === "ArrowUp" ? -1 : 1, context());
      if (!drop) return;
      event.preventDefault();
      commit(drop);
    };
    // One listener for every row's hover buttons.
    const onAct = (event: globalThis.MouseEvent) => {
      const button = (event.target as Element).closest?.("[data-threaded-act]");
      const id = button?.getAttribute("data-threaded-for");
      if (!button || !id) return;
      event.preventDefault();
      const actions = rowActions(store, rpc);
      if (button.getAttribute("data-threaded-act") === "settle") actions.settle(id);
      else actions.pin(id);
    };
    // Everything is open during a search, so a fold control there would only change the saved state out of sight.
    const onFoldClick = (event: globalThis.MouseEvent) => {
      if (!("searching" in scroller.dataset) || !(event.target as Element).closest?.(".threaded-fold, .threaded-pill, .threaded-header")) return;
      event.preventDefault();
      event.stopPropagation();
    };
    scroller.addEventListener("click", onFoldClick, true);
    scroller.addEventListener("click", onAct);
    scroller.addEventListener("keydown", onKey);
    const detachHover = attachHover(scroller, () => (latest.current.hover ? readNumber(latest.current.values, "hoverDelay") : null), () => readBoolean(latest.current.values, "hoverProjects"));
    return () => {
      detach();
      detachHover();
      scroller.removeEventListener("click", onFoldClick, true);
      scroller.removeEventListener("click", onAct);
      scroller.removeEventListener("keydown", onKey);
    };
  }, [scroller, rpc, inCard]);

  // Layout rebuilds whenever a thread starts or stops working, so this is the one place the paths are worked out.
  useLayoutEffect(() => {
    if (!guides) return;
    const working = (id: string) => {
      const thread = store.getThread(id);
      return !!thread && isWorking(thread);
    };
    paints.update(derivePaint(items, working, livePaths(store.threads(), working)));
  }, [items, guides, paints]);

  const style = useMemo(() => ({ "--threaded-row-height": `${itemHeight}px`, "--threaded-indent": `${indent}px`, ...text.vars }) as CSSProperties, [itemHeight, indent, text]);
  const renderContent = (item: Item, index: number) => {
    switch (item.kind) {
      case "divider":
        return <div className="threaded-divider"><span className="threaded-rule" /></div>;
      case "needs":
        return <Header level="top" group="needs" title="Needs You" count={item.count} foldKey={item.foldKey} folded={item.folded} foldedByDefault={item.foldedByDefault} toggle={toggle} />;
      case "needsRow":
        return <Stub store={store} id={item.id} depth={1} reveal={reveal} onNavigate={onNavigate} live />;
      case "super":
        return <Header level="top" group="super" title="Super Pins" count={item.count} foldKey={item.foldKey} folded={item.folded} foldedByDefault={item.foldedByDefault} toggle={toggle} />;
      case "project":
        return <Header level="top" title={item.title} color={item.color} projectId={item.projectId} count={item.count} foldKey={item.foldKey} folded={item.folded} foldedByDefault={item.foldedByDefault} toggle={toggle} />;
      case "section":
        return <Header level="section" section={item.section} folder={item.folder} title={sectionTitle(item.section, item.folder)} count={item.count} foldKey={item.foldKey} folded={item.folded} foldedByDefault={item.foldedByDefault} toggle={toggle} />;
      case "row":
        return <Row store={store} id={item.id} depth={item.depth} foldKey={item.foldKey} folded={item.folded} settled={item.settled} kids={item.kids} jump={jumpRows.has(item.id)} full={full} toggle={toggle} onNavigate={onNavigate} openInCard={cardGo} />;
      case "stub":
        return <Stub store={store} id={item.id} depth={item.depth} reveal={reveal} onNavigate={onNavigate} />;
      default:
        return index;
    }
  };

  const renderItem = (index: number, stickTop?: number) => {
    const item = items[index]!;
    return (
    <div key={item.key} className="threaded-item" data-threaded-key={item.key} data-kind={item.kind} data-threaded-index={index} data-project-live={edgeLive(item) || undefined} data-stuck={stickTop === undefined ? undefined : ""} style={stickTop === undefined ? edgeStyle(item) : ({ ...edgeStyle(item), "--threaded-stick-top": `${stickTop}px` } as CSSProperties)}>
      {guides ? guideFor(item) : null}
      {renderContent(item, index)}
    </div>
    );
  };

  // Rows mounted by a scroll join the phase already running.
  useLayoutEffect(() => {
    if (guides && phase) syncPhase(scroller);
  }, [parts, guides, phase, scroller]);

  const listStyle = useMemo(() => (inCard ? { ...style, height: Math.min(maxHeight, topOf(flow, items.length)) } : style), [inCard, style, maxHeight, flow, items.length]);
  return (
    <GuidePaintOf.Provider value={paints}>
    <div className="threaded-list" data-threaded-main={inCard ? undefined : ""} {...text.attrs} data-searching={searching ? "" : undefined} data-phase={phase || undefined} data-fade={fade > 0 ? "" : undefined} data-plain-rows={rowButtons && !inCard ? undefined : ""} data-card-list={inCard ? "" : undefined} style={listStyle} ref={setScroller}>
      {parts.map((part) =>
        part.kind === "gap" ? (
          <div
            key={`gap:${part.from}`}
            {...UNSEEN}
            className="threaded-gap"
            style={{ height: topOf(flow, part.to) - topOf(flow, part.from) }}
            data-sidebar-windowed-nav={inCard ? undefined : gapNav(items, part.from, part.to, projectOf)}
          />
        ) : (
          part.kind === "cap" ? (
            <CappedRun
              key={`cap:${items[part.cap.from - 1]?.key ?? part.cap.from}`}
              cap={part.cap}
              itemHeight={itemHeight}
              items={items}
              kept={kept}
              indexOf={indexOf}
              subscribeActive={store.subscribeActive}
              getActive={store.getActive}
              projectOf={inCard ? null : projectOf}
              working={stick ? workingNow : null}
              renderItem={renderItem}
            />
          ) : (
            renderItem(part.index)
          )
        ),
      )}
    </div>
    <CapThumb scroller={scroller} count={topOf(flow, items.length)} outer />
    </GuidePaintOf.Provider>
  );
});

/** The settings every list draws with. By value, so a settings refetch with the same numbers renders nothing. */
/** The kinds of drop switched off in settings. */
function dragOff(values: Record<string, unknown> | undefined): ReadonlySet<DragKind> {
  return new Set(DRAG_KINDS.filter((kind) => !readBoolean(values, DRAG_SETTINGS[kind])));
}

function useLook(values: Record<string, unknown> | undefined): LookProps {
  const full = readChoice(values, "density") === "full";
  const look = textLook(values);
  const lookKey = JSON.stringify(look);
  const text = useMemo(() => look, [lookKey]);
  const capped = readBoolean(values, "capSections");
  const capUnit = readChoice(values, "capUnit");
  const childCapped = readBoolean(values, "capChildren");
  const childUnit = readChoice(values, "capChildUnit");
  return {
    rowButtons: readBoolean(values, "rowButtons"),
    fade: readBoolean(values, "activityFade") ? readNumber(values, "fadeHours") : 0,
    full,
    hover: readBoolean(values, "hoverCard"),
    itemHeight: readNumber(values, "rowHeight") + (full ? FULL_EXTRA : 0),
    indent: readNumber(values, "indent"),
    guides: readBoolean(values, "guideLines"),
    phase: readBoolean(values, "phaseLines"),
    motion: readBoolean(values, "foldMotion"),
    stick: readBoolean(values, "stickWorking"),
    text,
    capView: capped && capUnit === "view" ? readNumber(values, "capView") : 0,
    capPixels: capped && capUnit === "pixels" ? readNumber(values, "capPixels") : 0,
    childView: childCapped && childUnit === "view" ? readNumber(values, "capChildView") : 0,
    childPixels: childCapped && childUnit === "pixels" ? readNumber(values, "capChildPixels") : 0,
  };
}

/** The switches rows and headers read through context. */
function ListLook({ values, children }: { values: Record<string, unknown> | undefined; children: ReactNode }) {
  const smallCaps = (["project", "section", "thread"] as const).filter((target) => readChoice(values, `${target}Case`) === "minis").join(" ");
  return <SmallCapsOn.Provider value={smallCaps}><IconsOn.Provider value={readBoolean(values, "projectIcons")}><NamesOn.Provider value={readBoolean(values, "sectionNames")}><NeedsTitleOn.Provider value={readBoolean(values, "needsTitle")}><SuperTitleOn.Provider value={readBoolean(values, "superTitle")}><CountsOn.Provider value={readBoolean(values, "showCounts")}>{children}</CountsOn.Provider></SuperTitleOn.Provider></NeedsTitleOn.Provider></NamesOn.Provider></IconsOn.Provider></SmallCapsOn.Provider>;
}

/** Through context, so a new projects array reaches the layout without rendering the menu around it. */
const Projects = createContext<ReturnType<typeof experimental_useSidebarThreads>["projects"]>([]);

/** Renders when the layout, the saved state or a setting changes: not on a status change or a thread switch. */
const Layout = memo(function Layout({ onNavigate }: BodyProps) {
  const projects = useContext(Projects);
  const { values, isLoading } = useSettings();
  const toggle = useSavedState();
  const version = useSyncExternalStore(store.subscribeLayout, store.getLayoutVersion);
  const saved = useSyncExternalStore(store.subscribeSaved, store.getSaved);
  const hasSaved = useSyncExternalStore(store.subscribeSaved, store.isLoaded);
  const [gaveUp, setGaveUp] = useState(false);
  const arrived = hasSaved && !isLoading;
  useEffect(() => {
    if (arrived) return;
    const timer = setTimeout(() => setGaveUp(true), FIRST_DRAW_WAIT);
    return () => clearTimeout(timer);
  }, [arrived]);
  // Drawn once with what was saved: drawn before it, every row mounted again when the folds and settings landed.
  const ready = arrived || gaveUp;
  const stubs = readBoolean(values, "superStubs");
  const spinner = readChoice(values, "spinner");
  useLayoutEffect(() => setSpinnerStyle(spinner), [spinner]);
  const phaseKey = JSON.stringify(PHASE_KEYS.map((key) => values?.[key]));
  useLayoutEffect(() => applyPhaseValues(values), [phaseKey]);
  const sort = readChoice(values, "activeSort") as ActiveSort;
  useEffect(() => store.setAttentionSort(sort === "waiting"), [sort]);
  useEffect(() => store.setActivitySort(sort === "recent"), [sort]);
  const needs = readBoolean(values, "needsYou");
  const superOn = readBoolean(values, "superPinsOn");
  useLayoutEffect(() => {
    store.setSuperOn(superOn);
    return attachProjectActivity(store, undefined, superOn);
  }, [superOn]);
  const divider = readBoolean(values, "groupDivider");
  const countNested = readBoolean(values, "countNested");
  const pinnedKids = readBoolean(values, "pinnedChildren");
  const peek = usePeek(values, "peekChildren", "peekStatusesOff");
  const projectPeek = usePeek(values, "peekProjects", "peekProjectStatusesOff");
  // Folded projects follow their own statuses, and only while busy children show at all.
  const peekProjects = peek ? projectPeek : null;
  useEffect(() => store.setPeek(Boolean(peek && (peek.size > 0 || (projectPeek?.size ?? 0) > 0))), [peek, projectPeek]);
  // The open thread stays listed under a folded parent or project while busy children show. Only a thread a fold
  // hides is returned, so a switch between listed threads rebuilds nothing.
  const keep = useSyncExternalStore(store.subscribeActive, () => {
    const id = store.getActive();
    const thread = id && peek ? store.getThread(id) : undefined;
    return thread && keepsOpen(thread, store.getThread, new Set(store.getSaved().folds)) ? thread.id : null;
  });
  const query = useSearch();
  const only = useMemo(() => searchIds(store.threads(), projects, query), [version, projects, query]);
  const items = useMemo(() => (ready ? buildLayout(store.threads(), projects, saved, { stubs, sort, needs, only, divider, countNested, superOn, peek, peekProjects, keep, pinnedKids }) : NO_ITEMS), [ready, version, projects, saved, stubs, sort, needs, only, divider, countNested, superOn, peek, peekProjects, keep, pinnedKids]);
  const look = useLook(values);
  if (!ready) return null;
  if (only && items.length === 0) return <div className="threaded-search-empty">No threads match</div>;
  return <ListLook values={values}><Windowed {...look} items={items} searching={only !== null} sort={sort} toggle={toggle} onNavigate={onNavigate} /></ListLook>;
});

type BodyProps = { onNavigate: () => void; empty?: boolean };

const NO_NAVIGATE = () => {};

/**
 * A part of the sidebar in a hover card: a project's sections and rows, or a thread's descendants. Same layout rules,
 * its own folds (never the sidebar's), its own scroll box no taller than `maxHeight`.
 */
export const CardList = memo(function CardList({ projectId, threadId, maxHeight, go, open }: { projectId?: string; threadId?: string; maxHeight: number; go: (id: string) => void; open: boolean }) {
  // Opens and shuts like a fold. Open when the card opens, it is simply there.
  const [shown, setShown] = useState(open);
  const box = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(open);
  const opening = useRef(false);
  const projects = useContext(Projects);
  const { values } = useSettings();
  // The card's own folds, from the defaults: folding here never changes the sidebar, and closing the card forgets them.
  // A project's card opens with its Pinned and Active threads' children showing; Settled stays shut.
  const [folds, setFolds] = useState<string[]>(() =>
    projectId && !threadId
      ? Array.from(store.threads())
          .filter((thread) => thread.projectId === projectId && sectionOf(thread, store.getSaved().settled) !== "settled")
          .map((thread) => threadFoldKey(thread.id))
      : [],
  );
  // Synchronous, as the sidebar's saved folds are: a shut fold's rows must be gone before its animation lets go of them,
  // or they show again for a frame.
  const toggle = useCallback<Toggle>((key) => flushSync(() => setFolds((before) => (before.includes(key) ? before.filter((item) => item !== key) : [...before, key]))), []);
  const version = useSyncExternalStore(store.subscribeLayout, store.getLayoutVersion);
  const saved = useSyncExternalStore(store.subscribeSaved, store.getSaved);
  const stubs = readBoolean(values, "superStubs");
  const sort = readChoice(values, "activeSort") as ActiveSort;
  const superOn = readBoolean(values, "superPinsOn");
  const countNested = readBoolean(values, "countNested");
  const pinnedKids = readBoolean(values, "pinnedChildren");
  const peek = usePeek(values, "peekChildren", "peekStatusesOff");
  const items = useMemo(() => {
    const scope = threadId ? { thread: threadId } : projectId ? { project: projectId } : null;
    return scope ? buildLayout(store.threads(), projects, { ...saved, folds }, { stubs, sort, countNested, superOn, scope, peek, pinnedKids }) : NO_ITEMS;
  }, [version, projects, saved, folds, stubs, sort, countNested, superOn, peek, pinnedKids, projectId, threadId]);
  const look = useLook(values);
  const motion = readBoolean(values, "foldMotion");
  useLayoutEffect(() => {
    if (open === wasOpen.current) return;
    wasOpen.current = open;
    if (open) {
      opening.current = true;
      setShown(true);
      return;
    }
    const node = box.current;
    if (!node || !motion) return setShown(false);
    // Opened again before it finished shutting: it stays.
    slideBox(node, false, () => setShown(wasOpen.current));
  }, [open, motion]);
  useLayoutEffect(() => {
    if (!opening.current || !shown || !box.current) return;
    opening.current = false;
    if (motion) slideBox(box.current, true);
  }, [shown, motion]);
  if (items.length === 0 || !shown) return null;
  return (
    <div ref={box} className="threaded-card-list">
      <ListLook values={values}>
        <Windowed {...look} items={items} searching={false} sort={sort} toggle={toggle} onNavigate={NO_NAVIGATE} cardGo={go} maxHeight={maxHeight} lead={threadId ? "children" : "section"} />
      </ListLook>
    </div>
  );
});

/** Asks for an auto-settle pass on load and when a rule changes. Renders nothing, and with no rule on sends nothing. */
function AutoSettle() {
  const rpc = useRpc<typeof rpcContract>();
  const { values } = useSettings();
  const hasAuto = useSyncExternalStore(store.subscribeSaved, () => store.getSaved().auto.length > 0);
  const merged = readBoolean(values, "autoSettleMerged");
  const quiet = readBoolean(values, "autoSettleQuiet");
  const days = readNumber(values, "autoSettleDays");
  const key = merged || quiet ? `${merged}:${quiet}:${days}` : hasAuto ? "off" : "";
  useEffect(() => {
    if (key) rpc.call("auto_settle", {}).catch(() => undefined);
  }, [rpc, key]);
  return null;
}

/** The menu stays outside the layout, so a row moving does not render it. */
const Body = memo(function Body({ onNavigate, empty }: BodyProps) {
  const hasThreads = useSyncExternalStore(store.subscribeLayout, () => store.size > 0);
  const layout = <Layout onNavigate={onNavigate} />;
  // A ref, not state: setting state here would draw the whole shell twice on load.
  const shellRef = useRef<HTMLDivElement>(null);
  // bb's wrapper keeps its own scrollbar lane, which stays empty because this list does the scrolling.
  // Held here, not by the rows, so a search with no results keeps the full width.
  useLayoutEffect(() => {
    let outer = shellRef.current?.parentElement ?? null;
    for (let step = 0; outer && step < 5 && !getComputedStyle(outer).scrollbarGutter.includes("stable"); step += 1) outer = outer.parentElement;
    if (!outer || !getComputedStyle(outer).scrollbarGutter.includes("stable")) return;
    const wrapper = outer;
    const before = wrapper.style.scrollbarGutter;
    wrapper.style.scrollbarGutter = "auto";
    return () => {
      wrapper.style.scrollbarGutter = before;
    };
  }, [hasThreads]);
  return hasThreads ? (
    <div ref={shellRef} className="threaded-shell">
      <SearchSlot at="top" />
      <Interactions>
        {layout}
        <CleanNoteHost title={noteTitle} />
        <AutoSettle />
      </Interactions>
      <SearchSlot at="bottom" />
      {/* Outside Interactions: React sends a portal's events to its parents, and a right click there is the list's. */}
      <HoverHost store={store} projects={Projects} />
    </div>
  ) : empty ? (
    // bb has answered and there is nothing to list: say so, and leave a way to the settings.
    <div className="threaded-empty">
      <b>No threads yet</b>
      <span>Start a thread in any project and it shows here, under its project.</span>
      <button type="button" className="threaded-reset" onClick={() => setPanelOpen(true)}>
        Threaded settings
      </button>
    </div>
  ) : (
    layout
  );
});

const noteTitle = (id: string) => store.getThread(id)?.displayTitle;

/**
 * Threads whose turn ended since the reader last opened them, while Finished Turns is on (null when off). Opening one
 * here clears it at once; opening it elsewhere clears it through the backend.
 */
function useFinished(activeThreadId: string | null | undefined): Finished | null {
  const rpc = useRpc<typeof rpcContract>();
  const { values } = useSettings();
  const on = readBoolean(values, "finishedUnread");
  const awayOn = on && readBoolean(values, "finishedAway");
  const [finished, setFinished] = useState<Finished>({});
  // Turns that ended while the window was in the background, kept on this page only until the window is back.
  const [away, setAway] = useState<Finished>({});
  useEffect(() => {
    if (!awayOn) return setAway({});
    let live = true;
    const busy = new Map<string, boolean>();
    for (const thread of store.threads()) busy.set(thread.id, isWorking(thread));
    const stop = store.subscribeChanges((ids) => {
      for (const id of ids) {
        const thread = store.getThread(id);
        const now = thread ? isWorking(thread) : false;
        if (busy.get(id) && !now && thread?.status === "idle" && !document.hasFocus()) {
          const at = Date.now();
          // The backend's own rule for a mark; the window may be back by the answer.
          rpc.call("finished_opened", { id }).then((opened) => {
            if (opened && live && !document.hasFocus()) setAway((current) => ({ ...current, [id]: at }));
          }, () => undefined);
        }
        busy.set(id, now);
      }
    });
    const back = () => setAway((current) => (Object.keys(current).length ? {} : current));
    window.addEventListener("focus", back);
    return () => {
      live = false;
      stop();
      window.removeEventListener("focus", back);
    };
  }, [awayOn, rpc]);
  useEffect(() => {
    if (!on) return setFinished({});
    let live = true;
    rpc.call("finished_list", {}).then((list) => live && setFinished(list), () => undefined);
    return () => {
      live = false;
    };
  }, [on, rpc]);
  useRealtime(FINISHED_CHANNEL, (payload) => {
    if (on) setFinished((current) => applyFinished(current, payload as FinishedChange));
  });
  // Before paint, so a turn ending in the open thread never flashes its mark.
  useLayoutEffect(() => {
    if (!on || !activeThreadId || !(activeThreadId in finished)) return;
    setFinished((current) => applyFinished(current, { kind: "clear", id: activeThreadId }));
    void rpc.call("finished_seen", { id: activeThreadId }).catch(() => undefined);
  }, [on, activeThreadId, finished, rpc]);
  return useMemo(() => (!on ? null : Object.keys(away).length ? { ...finished, ...away } : finished), [on, finished, away]);
}

/** When each thread last did work, from the backend; asked once per page for the threads it has. */
function useWorked(ids: readonly string[]): Worked {
  const rpc = useRpc<typeof rpcContract>();
  const [worked, setWorked] = useState<Worked>({});
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current || ids.length === 0) return;
    asked.current = true;
    rpc.call("worked_list", { ids: [...ids] }).then((list) => setWorked((current) => applyWorkedPush(current, { times: list })), () => (asked.current = false));
  }, [ids, rpc]);
  useRealtime(WORKED_CHANNEL, (payload) => setWorked((current) => applyWorkedPush(current, payload as WorkedPush)));
  return worked;
}

/** The statuses that keep a child listed under its folded parent; null while that is off. One set per choice, so memos hold. */
function usePeek(values: Record<string, unknown> | undefined, onKey: "peekChildren" | "peekProjects", offKey: "peekStatusesOff" | "peekProjectStatusesOff"): ReadonlySet<AttentionKind> | null {
  const on = readBoolean(values, onKey);
  const off = readText(values, offKey);
  const peek = useMemo(() => {
    if (!on) return null;
    const left = readCardOff(off, ATTENTION_KINDS);
    return new Set(ATTENTION_KINDS.filter((kind) => !left.has(kind)));
  }, [on, off]);
  return peek;
}

/** The only component that reads bb's thread list. It feeds the store and hands stable props down. */
export function ThreadedList({ activeThreadId, onNavigate }: PluginThreadListProps) {
  useTooltips();
  const { threads, projects, status } = experimental_useSidebarThreads();
  const empty = status === "ready" && threads.length === 0;
  // First paint: the effects below have not run yet, so read this render's array.
  const demo = useSyncExternalStore(subscribeDemo, getDemoUntil);
  // Animate All: the page's copy shows every thread outside Settled working until the preview ends.
  const finished = useFinished(activeThreadId);
  // Asked once with every thread there is; threads that arrive later get their times from turn events.
  const ids = useMemo(() => threads.map((thread) => thread.id), [threads.length > 0]);
  const worked = useWorked(ids);
  const copies = useRef(new WeakMap<(typeof threads)[number], (typeof threads)[number]>()).current;
  const workedCopies = useRef(new WeakMap<(typeof threads)[number], (typeof threads)[number]>()).current;
  const shown = useMemo(() => {
    const timed = markWorked(threads, worked, workedCopies);
    const base = demo ? demoThreads(timed, store.getSaved().settled) : timed;
    return finished ? markFinished(base, finished, copies) : base;
  }, [threads, demo, finished, copies, worked, workedCopies]);
  if (store.size === 0 && shown.length > 0) store.ingest(shown);
  useLayoutEffect(() => void store.ingest(shown), [shown]);
  useLayoutEffect(() => store.setActive(activeThreadId), [activeThreadId]);
  useLayoutEffect(() => store.mountList(), []);
  // Ages on the page move on by themselves; rows that mount or change get looked at again.
  useEffect(() => {
    const ages = attachAges();
    const offChanges = store.subscribeChanges(ages.poke);
    const offSaved = store.subscribeSaved(ages.poke);
    // Only Threaded's own scrolling mounts new ages: the timeline's scroll ends during a streaming turn are left alone.
    const onScrollEnd = (event: Event) => {
      if (event.target instanceof Element && event.target.closest("[class^='threaded-'], [class*=' threaded-']")) ages.poke();
    };
    document.addEventListener("scrollend", onScrollEnd, true);
    return () => {
      offChanges();
      offSaved();
      document.removeEventListener("scrollend", onScrollEnd, true);
      ages.stop();
    };
  }, []);
  // Stable for the rows' memo, whatever bb passes on each render.
  const navigateRef = useRef(onNavigate);
  navigateRef.current = onNavigate;
  const navigated = useCallback(() => navigateRef.current(), []);
  const body = useMemo(() => <Body onNavigate={navigated} empty={empty} />, [navigated, empty]);
  return <Projects.Provider value={projects}>{body}</Projects.Provider>;
}
