// The hover card of a project title: its actions, what is going on in it and its top-level threads.
import { projectRootsOf, startGlide } from "./hoverInfo";
import { Act, ListPill } from "./hoverParts";
import { CardList } from "./List";
import { useFitCard } from "./Hover";
import { useLayoutEffect, useReducer, useRef, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { experimental_Icon as Icon, useBbNavigate, useRpc, useSettings, type PluginSidebarProject } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { ageLabel, projectFoldKey, sectionOf, titleColors } from "./layout";
import { projectStats } from "./projectStats";
import { FULL_EXTRA, readBoolean, readChoice, readNumber, type ActiveSort } from "./shared";
import { store } from "./threads";
import { IconsOn, ProjectIcon, ProjectName } from "./Items";
import { FLOAT_ICON, PinBar, pinLayer, pinStyle, raisePin, removePin, type Pinned } from "./PinnedCard";


// Drawn here: this mark is not in bb's icon set.
const REMOVE_ICON = (
  <svg viewBox="0 0 16 16" role="presentation" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
    <path d="M4 4l8 8M12 4l-8 8" />
  </svg>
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
  const [listFlipped, setListFlipped] = useState(false);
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
  useFitCard(node, rowTop, place, Boolean(pin));

  const saved = store.getSaved();
  const stats = projectStats(store.threads(), id, saved.settled, Date.now());
  const color = saved.projects.colors?.[id];
  const seeded = titleColors([project], saved.projects.colors ?? {}).get(id);
  const roots = projectRootsOf(store.threads(), id);
  const listed = roots.filter((root) => sectionOf(root, saved.settled) !== "settled").length;
  const listOn = readBoolean(values, "hoverFamily");
  const listOpen = listFlipped !== readBoolean(values, "hoverListProject");
  const canFold = listOn && roots.length > 0;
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
  const width = readNumber(values, "hoverWidth");
  const rowHeight = readNumber(values, "rowHeight") + (readChoice(values, "density") === "full" ? FULL_EXTRA : 0);
  const actionsInBar = Boolean(pin) && readBoolean(values, "hoverActionsInBar");
  const actionRow = (
    <div className="threaded-hover-actions" data-icons={readBoolean(values, "hoverActionLabels") ? undefined : ""}>
      {actionsInBar ? null : (
        <Act
          icon={FLOAT_ICON}
          label="Float"
          title={pin ? "Already floating" : "Float this card on top"}
          disabled={Boolean(pin)}
          onClick={(event) => {
            const card = event.currentTarget.closest<HTMLElement>(".threaded-hover");
            if (card) onPin?.(card);
          }}
        />
      )}
      <Act
        icon="MessageSquarePlus"
        label="New Thread"
        title="Start a thread in this project"
        onClick={() => {
          close();
          navigate.toCompose({ projectId: id, focusPrompt: true });
        }}
      />
      <Act icon={REMOVE_ICON} label="Hide" title="Hide from this list; bring it back in Threaded's settings" onClick={hide} />
      <Act
        icon="Settings"
        label="Project"
        title="bb's settings for this project"
        onClick={() => {
          close();
          goTo(project.settingsHref);
        }}
      />
    </div>
  );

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
    >
      {pin ? <PinBar pin={pin} title={project.name}>{actionsInBar ? actionRow : null}</PinBar> : null}
      {actionsInBar ? null : actionRow}
      {/* Like the project's row in the sidebar: a line to the pill, and a click anywhere on it opens or shuts the list. */}
      <div
        className="threaded-hover-crumbs threaded-project-head"
        data-phase={readBoolean(values, "phaseLines") ? "" : undefined}
        data-line-live={stats.working > 0 || undefined}
        data-edge-live={stats.working > 0 || undefined}
        data-folds={canFold ? "" : undefined}
        onClick={(event) => {
          // The pill opens and shuts the list itself.
          if (!canFold || (event.target as Element).closest(".threaded-card-pill")) return;
          setListFlipped((before) => !before);
        }}
      >
        <span className="threaded-hover-project" data-live={stats.working > 0 || undefined} data-threaded-tip={`Project ${project.name}`}>
          <IconsOn.Provider value>
            <ProjectIcon projectId={id} title={project.name} />
          </IconsOn.Provider>
          <ProjectName name={project.name} />
        </span>
        <span
          className="threaded-rule threaded-project-rule"
          data-live={stats.working > 0 && readBoolean(values, "projectRuleLive") ? "" : undefined}
          style={{ "--threaded-project-rule-alpha": `${readNumber(values, "projectRuleAlpha")}%`, "--threaded-project-rule-live-alpha": `${readNumber(values, "projectRuleLiveAlpha")}%` } as CSSProperties}
        />
        {stats.lastActive !== null && !stats.working ? (
          <span className="threaded-project-stats" data-threaded-tip={new Date(stats.lastActive).toLocaleString()}>
            {ageLabel(stats.lastActive, Date.now())} ago
          </span>
        ) : null}
        {listOn ? <ListPill foldKey={projectFoldKey(id)} count={listed} empty={roots.length === 0} open={listOpen} onToggle={() => setListFlipped((before) => !before)} name="threads" /> : null}
      </div>
      {listOn && roots.length > 0 ? <CardList key={id} open={listOpen} projectId={id} maxHeight={Math.round((innerHeight * readNumber(values, "hoverListView")) / 100)} go={openThread} /> : null}
    </div>,
    pin ? pinLayer() : document.body,
  );
}
