import { useTooltips } from "./tooltip";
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
import { CleanNoteHost, HoverHost, attachHover, rowActions } from "./Hover";
import { CountsOn, NamesOn, SmallCapsOn, NeedsTitleOn, SuperTitleOn, GuideLines, IconsOn, Header, Row, Stub, UNSEEN, sectionTitle, type Toggle } from "./Items";
import { attachFade } from "./fade";
import { attachProjectActivity } from "./projectActivity";
import { derivePaint, guidePaint, livePaths } from "./guides";
import { attachPhaseSync, syncPhase } from "./phase";
import { textLook, type TextLook } from "./typography";
import { searchIds } from "./search";
import { SearchSlot, useSearch } from "./SearchBox";
import { CapThumb, CappedRun, useRange } from "./Capped";
import { capChain, capHeightFor, flowSegments, foldRun, makeFlow, subFlow, topOf } from "./flow";
import { collapse, expand } from "./foldMotion";
import { setSpinnerStyle } from "./Spinner";
import { buildLayout, type Item } from "./layout";
import { CHANNEL, FULL_EXTRA, SETTINGS, readBoolean, readChoice, readNumber, type ActiveSort, type Change, LIMITS_CHANNEL, PORTS_CHANNEL, type LimitChange, type PortChange } from "./shared";
import { isWorking, restsSettled } from "./store";
import { store } from "./threads";
import { JUMP_ROWS, gapNav, keptIndexes } from "./window";

export { store };
// Automated pages only: the budget probes read the store from here.
if (navigator.webdriver) (window as unknown as { __threaded: unknown }).__threaded = store;

/** Moves the open thread's highlight by hand, so a switch renders no row. React's next render of a row agrees with it. */
function attachActivePaint(list: HTMLElement) {
  const paint = (id: string | null, on: boolean) => {
    if (id === null) return;
    const row = list.querySelectorAll<HTMLElement>(`.threaded-row:not([data-live])[data-threaded-id="${CSS.escape(id)}"]`);
    // A Super Pin has two rows: its own, and the greyed one in its project.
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

/** How long the first draw waits for the saved state and settings before drawing without them. */
const FIRST_DRAW_WAIT = 1200;
const NO_ITEMS: readonly Item[] = [];

/** Loads the saved state once and follows other windows' changes. */
function useSavedState() {
  const rpc = useRpc<typeof rpcContract>();
  useEffect(() => {
    let live = true;
    // A failed load leaves the empty state: the list still works, and the next mount asks again.
    rpc.call("state", {}).then(
      (state) => {
        if (live) store.load(state);
      },
      () => store.markLoaded(),
    );
    return () => {
      live = false;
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
  // Until the first right click the menu is closed, so any thread will do.
  const thread = target ?? (store.threads().next().value as PluginSidebarThread);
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
const Windowed = memo(function Windowed({ rowButtons, fade, items, itemHeight, indent, guides, phase, motion, stick, text, searching, capView, capPixels, childView, childPixels, sort, full, hover, toggle: saveToggle, onNavigate }: { rowButtons: boolean; fade: number; items: readonly Item[]; itemHeight: number; indent: number; guides: boolean; phase: boolean; motion: boolean; stick: boolean; text: TextLook; searching: boolean; capView: number; capPixels: number; childView: number; childPixels: number; sort: ActiveSort; full: boolean; hover: boolean; toggle: Toggle; onNavigate: () => void }) {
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
  const flow = useMemo(() => makeFlow(items, itemHeight, capHeight, childHeight), [items, itemHeight, capHeight, childHeight]);
  const { from, to } = useRange(scroller, itemHeight, items.length, flow);
  const indexOf = useMemo(() => {
    const map = new Map<string, number>();
    items.forEach((item, index) => {
      if (item.kind === "row") map.set(item.id, index);
    });
    return map;
  }, [items]);
  // Null while the open thread is inside the range, so a switch between mounted rows does not render the window.
  useEffect(() => attachPhaseSync(document), []);
  useLayoutEffect(() => (fade > 0 ? attachFade(store, fade) : undefined), [fade]);
  useLayoutEffect(() => (scroller ? attachActivePaint(scroller) : undefined), [scroller]);
  const keptActive = useSyncExternalStore(store.subscribeActive, () => {
    const id = store.getActive();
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
    for (const item of items) {
      if (item.kind !== "row") continue;
      ids.add(item.id);
      if (ids.size === JUMP_ROWS) break;
    }
    return ids;
  }, [items]);

  // Read at drop time, so the listeners stay put while the items change.
  const values = useSettings().values;
  const latest = useRef({ items, itemHeight, sort, hover, values });
  latest.current = { items, itemHeight, sort, hover, values };

  const opening = useRef<string | null>(null);
  const closing = useRef(new Set<string>());
  const toggle = useCallback<Toggle>(
    (key, foldedByDefault, folded) => {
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
      collapse(scroller, foldRun(current, index), () => {
        closing.current.delete(key);
        saveToggle(key, foldedByDefault, folded);
      });
    },
    [motion, scroller, saveToggle],
  );
  useLayoutEffect(() => {
    const key = opening.current;
    if (!key || !scroller) return;
    opening.current = null;
    const index = items.findIndex((item) => "foldKey" in item && item.foldKey === key);
    if (index >= 0) expand(scroller, foldRun(items, index));
  }, [items, scroller]);
  useEffect(() => {
    if (!scroller) return;
    const context = (): DropContext => {
      const saved = store.getSaved();
      const isSettled = (id: string) => {
        const thread = store.getThread(id);
        return thread !== undefined && restsSettled(thread, saved.settled);
      };
      return { thread: (id) => store.getThread(id), isSettled, settled: saved.settled, superPins: store.superOn() ? saved.superPins : [], projectOrder: saved.projects.order, manual: latest.current.sort === "manual", sortName: SETTINGS.activeSort.experimental_optionLabels[latest.current.sort] };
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
      itemHeight: () => latest.current.itemHeight,
      resolve: (from, over, fraction) => resolveDrop(latest.current.items, from, over, fraction, context()),
      commit,
    });
    const onKey = (event: KeyboardEvent) => {
      if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown") || "searching" in scroller.dataset) return;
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
  }, [scroller, rpc]);

  // Layout rebuilds whenever a thread starts or stops working, so this is the one place the paths are worked out.
  useLayoutEffect(() => {
    if (!guides) return;
    const working = (id: string) => {
      const thread = store.getThread(id);
      return !!thread && isWorking(thread);
    };
    guidePaint.update(derivePaint(items, working, livePaths(store.threads(), working)));
  }, [items, guides]);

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
        return <Header level="section" section={item.section} title={sectionTitle(item.section)} count={item.count} foldKey={item.foldKey} folded={item.folded} foldedByDefault={item.foldedByDefault} toggle={toggle} />;
      case "row":
        return <Row store={store} id={item.id} depth={item.depth} foldKey={item.foldKey} folded={item.folded} settled={item.settled} kids={item.kids} jump={jumpRows.has(item.id)} full={full} toggle={toggle} onNavigate={onNavigate} />;
      case "stub":
        return <Stub store={store} id={item.id} depth={item.depth} reveal={reveal} onNavigate={onNavigate} />;
      default:
        return index;
    }
  };

  const renderItem = (index: number, stickTop?: number) => {
    const item = items[index]!;
    return (
    <div key={item.key} className="threaded-item" data-kind={item.kind} data-threaded-index={index} data-project-live={edgeLive(item) || undefined} data-stuck={stickTop === undefined ? undefined : ""} style={stickTop === undefined ? edgeStyle(item) : ({ ...edgeStyle(item), "--threaded-stick-top": `${stickTop}px` } as CSSProperties)}>
      {guides ? guideFor(item) : null}
      {renderContent(item, index)}
    </div>
    );
  };

  // Rows mounted by a scroll join the phase already running.
  useLayoutEffect(() => {
    if (guides && phase) syncPhase(scroller);
  }, [parts, guides, phase, scroller]);

  return (
    <>
    <div className="threaded-list" {...text.attrs} data-searching={searching ? "" : undefined} data-phase={phase || undefined} data-fade={fade > 0 ? "" : undefined} data-plain-rows={rowButtons ? undefined : ""} style={style} ref={setScroller}>
      {parts.map((part) =>
        part.kind === "gap" ? (
          <div
            key={`gap:${part.from}`}
            {...UNSEEN}
            className="threaded-gap"
            style={{ height: topOf(flow, part.to) - topOf(flow, part.from) }}
            data-sidebar-windowed-nav={gapNav(items, part.from, part.to, projectOf)}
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
              projectOf={projectOf}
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
    </>
  );
});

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
  const sort = readChoice(values, "activeSort") as ActiveSort;
  useEffect(() => store.setAttentionSort(sort === "recent" || sort === "waiting"), [sort]);
  const needs = readBoolean(values, "needsYou");
  const superOn = readBoolean(values, "superPinsOn");
  useLayoutEffect(() => {
    store.setSuperOn(superOn);
    return attachProjectActivity(store, undefined, superOn);
  }, [superOn]);
  const divider = readBoolean(values, "groupDivider");
  const countNested = readBoolean(values, "countNested");
  const query = useSearch();
  const only = useMemo(() => searchIds(store.threads(), projects, query), [version, projects, query]);
  const items = useMemo(() => (ready ? buildLayout(store.threads(), projects, saved, { stubs, sort, needs, only, divider, countNested, superOn }) : NO_ITEMS), [ready, version, projects, saved, stubs, sort, needs, only, divider, countNested, superOn]);
  const full = readChoice(values, "density") === "full";
  // By value: a settings refetch hands over a new object with the same numbers, and the window must not render for it.
  const look = textLook(values);
  const lookKey = JSON.stringify(look);
  const text = useMemo(() => look, [lookKey]);
  const capped = readBoolean(values, "capSections");
  const capUnit = readChoice(values, "capUnit");
  const childCapped = readBoolean(values, "capChildren");
  const childUnit = readChoice(values, "capChildUnit");
  if (!ready) return null;
  if (only && items.length === 0) return <div className="threaded-search-empty">No threads match</div>;
  const smallCaps = (["project", "section", "thread"] as const).filter((target) => readChoice(values, `${target}Case`) === "minis").join(" ");
  return <SmallCapsOn.Provider value={smallCaps}><IconsOn.Provider value={readBoolean(values, "projectIcons")}><NamesOn.Provider value={readBoolean(values, "sectionNames")}><NeedsTitleOn.Provider value={readBoolean(values, "needsTitle")}><SuperTitleOn.Provider value={readBoolean(values, "superTitle")}><CountsOn.Provider value={readBoolean(values, "showCounts")}><Windowed rowButtons={readBoolean(values, "rowButtons")} fade={readBoolean(values, "activityFade") ? readNumber(values, "fadeHours") : 0} items={items} full={full} hover={readBoolean(values, "hoverCard")} itemHeight={readNumber(values, "rowHeight") + (full ? FULL_EXTRA : 0)} indent={readNumber(values, "indent")} guides={readBoolean(values, "guideLines")} phase={readBoolean(values, "phaseLines")} motion={readBoolean(values, "foldMotion")} stick={readBoolean(values, "stickWorking")} text={text} searching={only !== null} capView={capped && capUnit === "view" ? readNumber(values, "capView") : 0} capPixels={capped && capUnit === "pixels" ? readNumber(values, "capPixels") : 0} childView={childCapped && childUnit === "view" ? readNumber(values, "capChildView") : 0} childPixels={childCapped && childUnit === "pixels" ? readNumber(values, "capChildPixels") : 0} sort={sort} toggle={toggle} onNavigate={onNavigate} /></CountsOn.Provider></SuperTitleOn.Provider></NeedsTitleOn.Provider></NamesOn.Provider></IconsOn.Provider></SmallCapsOn.Provider>;
});

type BodyProps = { onNavigate: () => void };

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
const Body = memo(function Body({ onNavigate }: BodyProps) {
  const hasThreads = useSyncExternalStore(store.subscribeLayout, () => store.size > 0);
  const layout = <Layout onNavigate={onNavigate} />;
  const [shell, setShell] = useState<HTMLElement | null>(null);
  // bb's wrapper keeps its own scrollbar lane, which stays empty because this list does the scrolling.
  // Held here, not by the rows, so a search with no results keeps the full width.
  useLayoutEffect(() => {
    let outer = shell?.parentElement ?? null;
    for (let step = 0; outer && step < 5 && !getComputedStyle(outer).scrollbarGutter.includes("stable"); step += 1) outer = outer.parentElement;
    if (!outer || !getComputedStyle(outer).scrollbarGutter.includes("stable")) return;
    const wrapper = outer;
    const before = wrapper.style.scrollbarGutter;
    wrapper.style.scrollbarGutter = "auto";
    return () => {
      wrapper.style.scrollbarGutter = before;
    };
  }, [shell]);
  return hasThreads ? (
    <div ref={setShell} className="threaded-shell">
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
  ) : (
    layout
  );
});

const noteTitle = (id: string) => store.getThread(id)?.displayTitle;

/** The only component that reads bb's thread list. It feeds the store and hands stable props down. */
export function ThreadedList({ activeThreadId, onNavigate }: PluginThreadListProps) {
  useTooltips();
  const { threads, projects } = experimental_useSidebarThreads();
  // First paint: the effects below have not run yet, so read this render's array.
  if (store.size === 0 && threads.length > 0) store.ingest(threads);
  useLayoutEffect(() => void store.ingest(threads), [threads]);
  useLayoutEffect(() => store.setActive(activeThreadId), [activeThreadId]);
  useLayoutEffect(() => store.mountList(), []);
  // Stable for the rows' memo, whatever bb passes on each render.
  const navigateRef = useRef(onNavigate);
  navigateRef.current = onNavigate;
  const navigated = useCallback(() => navigateRef.current(), []);
  const body = useMemo(() => <Body onNavigate={navigated} />, [navigated]);
  return <Projects.Provider value={projects}>{body}</Projects.Provider>;
}
