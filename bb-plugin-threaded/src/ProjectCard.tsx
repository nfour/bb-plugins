// The hover card of a project title: its actions, what is going on in it, and the settings that are the project's own.
import { useLayoutEffect, useReducer, useRef, useEffect, type CSSProperties, type FocusEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { experimental_Icon as Icon, useBbNavigate, useRpc, useSettings, type PluginSidebarProject } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { ageLabel, isFolded, projectFoldKey, titleColors } from "./layout";
import { ColorPick, setPanelOpen } from "./Panel";
import { moveSection, projectStats } from "./projectStats";
import { ALL_PROJECTS, DEFAULT_SECTIONS, FULL_EXTRA, readBoolean, readChoice, readNumber, type Section, type SectionConfig } from "./shared";
import { store } from "./List";
import { IconsOn, ProjectIcon } from "./Items";
import { PinBar, PinButton, pinLayer, pinStyle, raisePin, removePin, type Pinned } from "./PinnedCard";

const TITLES: Record<Section, string> = { pinned: "Pinned", working: "Working", active: "Active", settled: "Settled" };

function Act({ icon, label, title, on, onClick }: { icon: string | ReactNode; label: string; title: string; on?: boolean; onClick: () => void }) {
  return (
    <button type="button" className="threaded-hover-act" title={title} data-on={on || undefined} onClick={onClick}>
      {typeof icon === "string" ? <Icon name={icon} aria-hidden /> : icon}
      <span>{label}</span>
    </button>
  );
}

// Drawn here: this mark is not in bb's icon set.
const REMOVE_ICON = (
  <svg viewBox="0 0 16 16" role="presentation" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
    <path d="M4 4l8 8M12 4l-8 8" />
  </svg>
);

const Stat = ({ title, tone, children }: { title: string; tone?: string; children: ReactNode }) => (
  <span className="threaded-project-stat" data-tone={tone} title={title}>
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
    const frame = requestAnimationFrame(() => (card.dataset.placed = ""));
    return () => cancelAnimationFrame(frame);
  });

  const saved = store.getSaved();
  const stats = projectStats(store.threads(), id, saved.settled, Date.now());
  const foldKey = projectFoldKey(id);
  const folded = isFolded(new Set(saved.folds), foldKey, false);
  const configs = saved.projects.sections;
  const own = configs[id];
  const config: SectionConfig = own ?? configs[ALL_PROJECTS] ?? DEFAULT_SECTIONS;
  const color = saved.projects.colors?.[id];
  const seeded = titleColors([project], saved.projects.colors ?? {}).get(id);
  const write = (value: SectionConfig | null) => {
    store.apply({ kind: "sections", projectId: id, value });
    rpc.call("sections", { projectId: id, value }).catch(() => rpc.call("state", {}).then(store.load, () => undefined));
  };
  const flip = (list: "off" | "folded", section: Section) =>
    write({ ...config, [list]: config[list].includes(section) ? config[list].filter((item) => item !== section) : [...config[list], section] });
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
      style={{ ...(pin ? pinStyle(pin) : { left }), width, "--threaded-hover-row": `${rowHeight}px` } as CSSProperties}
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
        <span className="threaded-hover-project" title={`Project ${project.name}`}>
          <IconsOn.Provider value>
            <ProjectIcon projectId={id} title={project.name} />
          </IconsOn.Provider>
          <span>{project.name}</span>
        </span>
      </div>
      <div className="threaded-hover-chips">
        <Stat title="Listed threads">{stats.total} threads</Stat>
        {stats.working ? <Stat title="Working now" tone="work">{stats.working} working</Stat> : null}
        {stats.waiting ? <Stat title="Waiting for you" tone="ask">{stats.waiting} waiting</Stat> : null}
        {stats.unread ? <Stat title="Unread">{stats.unread} unread</Stat> : null}
        <Stat title="In Settled">{stats.settled} settled</Stat>
        {stats.lastActive !== null && !stats.working ? <Stat title={new Date(stats.lastActive).toLocaleString()}>{ageLabel(stats.lastActive, Date.now())} ago</Stat> : null}
      </div>
      <div className="threaded-project-line">
        <b>Colour</b>
        <ColorPick projectId={id} name={project.name} color={color} seeded={seeded} />
      </div>
      <div className="threaded-project-sections">
        <div className="threaded-project-line">
          <b>Sections</b>
          {own ? (
            <button type="button" className="threaded-project-follow" title="Use the sections set for all projects" onClick={() => write(null)}>
              Follow all
            </button>
          ) : (
            <small>Following all projects</small>
          )}
        </div>
        {config.order.map((section, index) => {
          const shown = !config.off.includes(section);
          return (
            <div key={section} className="threaded-project-section" data-off={shown ? undefined : ""}>
              <span>{TITLES[section]}</span>
              <button type="button" aria-pressed={shown} onClick={() => flip("off", section)}>
                Shown
              </button>
              <button type="button" aria-pressed={config.folded.includes(section)} disabled={!shown} onClick={() => flip("folded", section)}>
                Folded
              </button>
              <button type="button" aria-label={`Move ${TITLES[section]} up`} disabled={index === 0} onClick={() => write({ ...config, order: moveSection(config.order, index, -1) })}>
                ↑
              </button>
              <button type="button" aria-label={`Move ${TITLES[section]} down`} disabled={index === config.order.length - 1} onClick={() => write({ ...config, order: moveSection(config.order, index, 1) })}>
                ↓
              </button>
            </div>
          );
        })}
      </div>
    </div>,
    pin ? pinLayer() : document.body,
  );
}
