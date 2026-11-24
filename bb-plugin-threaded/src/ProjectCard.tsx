// The hover card of a project title: its actions, what is going on in it, its colour and its top-level threads.
import { projectRootsOf, startGlide } from "./hoverInfo";
import { Act, FamilySection } from "./hoverParts";
import { useLayoutEffect, useReducer, useRef, useEffect, type CSSProperties, type FocusEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { experimental_Icon as Icon, useBbNavigate, useRpc, useSettings, type PluginSidebarProject } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { ageLabel, isFolded, projectFoldKey, sectionOf, titleColors } from "./layout";
import { ColorPick, setPanelOpen } from "./Panel";
import { projectStats } from "./projectStats";
import { CARD_CHILDREN, FULL_EXTRA, readBoolean, readChoice, readNumber } from "./shared";
import { store } from "./threads";
import { IconsOn, ProjectIcon, ProjectName } from "./Items";
import { PinBar, PinButton, pinLayer, pinStyle, raisePin, removePin, type Pinned } from "./PinnedCard";


// Drawn here: this mark is not in bb's icon set.
const REMOVE_ICON = (
  <svg viewBox="0 0 16 16" role="presentation" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
    <path d="M4 4l8 8M12 4l-8 8" />
  </svg>
);

const Stat = ({ title, tone, children }: { title: string; tone?: string; children: ReactNode }) => (
  <span className="threaded-project-stat" data-tone={tone} data-threaded-tip={title}>
    {children}
  </span>
);

/** bb's router follows history, so its settings page opens without reloading the app. */
function goTo(href: string) {
  history.pushState(null, "", href);
  dispatchEvent(new PopStateEvent("popstate"));
}

export function ProjectCard(props: { project: PluginSidebarProject; left: number; rowTop: number; place: (node: HTMLElement, rowTop: number) => void; onEnter: () => void; onLeave: () => void; close: () => void; onPin?: (card: HTMLElement) => void; pin?: Pinned }) {
  const { project, left, rowTop, place, onEnter, onLeave, close, onPin, pin } = props;
  const id = project.id;
  const rpc = useRpc<typeof rpcContract>();
  const navigate = useBbNavigate();
  const { values } = useSettings();
  const [, repaint] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    const stopSaved = store.subscribeSaved(repaint);
    const stopChanges = store.subscribeChanges(repaint);
    return () => {
      stopSaved();
      stopChanges();
    };
  }, []);
  const node = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const card = node.current;
    if (!card || pin) return;
    place(card, rowTop);
    if ("placed" in card.dataset) return;
    return startGlide(card);
  });

  const saved = store.getSaved();
  const stats = projectStats(store.threads(), id, saved.settled, Date.now());
  const foldKey = projectFoldKey(id);
  const folded = isFolded(new Set(saved.folds), foldKey, false);
  const color = saved.projects.colors?.[id];
  const seeded = titleColors([project], saved.projects.colors ?? {}).get(id);
  type Root = Parameters<typeof sectionOf>[0];
  const inSettled = (child: Root) => sectionOf(child, saved.settled) === "settled";
  const roots = projectRootsOf(store.threads(), id, CARD_CHILDREN, inSettled);
  const openThread = (threadId: string) => {
    if (!pin) close();
    navigate.toThread(threadId);
  };
  const hide = () => {
    close();
    if (pin) removePin(pin.key);
    store.apply({ kind: "omitted", ids: [...new Set([...saved.projects.omitted, id])] });
    rpc.call("omit", { projectId: id, on: true }).catch(() => rpc.call("state", {}).then(store.load, () => undefined));
  };
  const leaveAfterPicker = (event: FocusEvent<HTMLDivElement>) => {
    // The colour picker's popup is outside the card, so the card waits for it to close.
    if ((event.target as HTMLInputElement).type === "color" && !node.current?.matches(":hover")) onLeave();
  };
  const width = readNumber(values, "hoverWidth");
  const rowHeight = readNumber(values, "rowHeight") + (readChoice(values, "density") === "full" ? FULL_EXTRA : 0);

  return createPortal(
    <div
      ref={node}
      className="threaded-hover threaded-project-card"
      role="dialog"
      aria-label={project.name}
      data-pinned={pin ? "" : undefined}
      data-over-pins={!pin && readBoolean(values, "hoverAbovePins") ? "" : undefined}
      style={{ ...(pin ? pinStyle(pin) : { left }), width, "--threaded-hover-row": `${rowHeight}px`, "--threaded-hover-color": color ?? seeded ?? "var(--foreground)" } as CSSProperties}
      onPointerEnter={pin ? undefined : onEnter}
      onPointerLeave={pin ? undefined : onLeave}
      onPointerDownCapture={pin ? raisePin : undefined}
      onFocusCapture={pin ? raisePin : undefined}
      onBlurCapture={pin ? undefined : leaveAfterPicker}
    >
      {pin ? <PinBar pin={pin} title={project.name} /> : onPin ? <PinButton onPin={onPin} /> : null}
      <div className="threaded-hover-actions">
        <Act
          icon="Plus"
          label="New Thread"
          title="Start a thread in this project"
          onClick={() => {
            close();
            navigate.toCompose({ projectId: id, focusPrompt: true });
          }}
        />
        <Act icon={folded ? "ChevronRight" : "ChevronDown"} label={folded ? "Unfold" : "Fold"} title={folded ? "Show this project's threads" : "Fold this project"} onClick={() => void store.fold(foldKey, !folded, (key, on) => rpc.call("fold", { key, on }))} />
        <Act icon={REMOVE_ICON} label="Remove" title="Remove from this list; bring it back in Threaded's settings" onClick={hide} />
        <Act
          icon="Settings"
          label="Project"
          title="bb's settings for this project"
          onClick={() => {
            close();
            goTo(project.settingsHref);
          }}
        />
        <Act
          icon="ListView"
          label="Threaded"
          title="Threaded's settings"
          onClick={() => {
            close();
            setPanelOpen(true);
          }}
        />
      </div>
      <div className="threaded-hover-crumbs">
        <span className="threaded-hover-project" data-threaded-tip={`Project ${project.name}`}>
          <IconsOn.Provider value>
            <ProjectIcon projectId={id} title={project.name} />
          </IconsOn.Provider>
          <ProjectName name={project.name} />
        </span>
      </div>
      <div className="threaded-hover-chips">
        <Stat title="Listed threads">{stats.total} threads</Stat>
        {stats.working ? <Stat title="Working now" tone="work">{stats.working} working</Stat> : null}
        {stats.waiting ? <Stat title="Waiting for you" tone="ask">{stats.waiting} waiting</Stat> : null}
        {stats.failed ? <Stat title="Failed, not read yet" tone="fail">{stats.failed} failed</Stat> : null}
        {stats.tasks ? <Stat title="Background tasks still going">{stats.tasks} tasks</Stat> : null}
        {stats.unread ? <Stat title="Unread">{stats.unread} unread</Stat> : null}
        <Stat title="In Settled">{stats.settled} settled</Stat>
        {stats.lastActive !== null && !stats.working ? <Stat title={new Date(stats.lastActive).toLocaleString()}>{ageLabel(stats.lastActive, Date.now())} ago</Stat> : null}
      </div>
      <div className="threaded-project-line">
        <b>Colour</b>
        <ColorPick projectId={id} name={project.name} color={color} seeded={seeded} />
      </div>
      {readBoolean(values, "hoverFamily") ? <FamilySection family={roots} isApart={inSettled} now={Date.now()} go={openThread} /> : null}
    </div>,
    pin ? pinLayer() : document.body,
  );
}
