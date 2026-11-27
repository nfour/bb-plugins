// The settings, floating over the page from a thread action, and the same content as a section of bb's settings
// page. Mounted only while open. Sliders write the list's custom properties while dragged and save once on release.
import { PART_ICONS, RAIL_ICONS } from "./PanelIcons";
import { useTooltips } from "./tooltip";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useRpc, useSettings } from "@get-bb/plugin-sdk/app";
import { SETTINGS, readBoolean, type BooleanKey } from "./shared";
import type { rpcContract } from "../server";
import { store } from "./threads";
import { NEEDS, PANEL, PART_TITLES, matchGroup, partOf, partsOf, type GroupId, type Part, type PanelGroup, type PanelTab, type SettingKey } from "./panelLayout";
import { SearchIcon } from "./SearchIcon";
import { GroupReset, InPartOf, SaveNote, Shown, found } from "./panelControls";
import { GroupBody } from "./panelPages";

// The tab stays where it was when the panel is opened again.
let lastTab: PanelTab = "Sidebar";
const lastInner: Partial<Record<PanelTab, GroupId>> = {};

type PanelPage = { tab: PanelTab; groups: readonly (PanelGroup & { id: GroupId })[] };
const PAGES = PANEL as readonly PanelPage[];
let open = false;
const listeners = new Set<() => void>();
export function setPanelOpen(next: boolean) {
  if (next === open) return;
  open = next;
  listeners.forEach((listener) => listener());
}
/** The project a jump asked for: its fold under Your Projects opens, once. */
let focusProject: string | null = null;
const jumps = new Set<() => void>();
export const takeFocusProject = () => {
  const id = focusProject;
  focusProject = null;
  return id;
};
/** Opens the panel at a project's own settings, from its hover card. */
export function openProjectSettings(projectId: string) {
  lastTab = "Projects";
  lastInner.Projects = "projects";
  focusProject = projectId;
  jumps.forEach((jump) => jump());
  setPanelOpen(true);
}
const subscribeOpen = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** One group the find box matched, under the name of where it lives. */
function FoundGroup({ group, tab, query }: { group: PanelPage["groups"][number]; tab: string; query: string }) {
  const match = matchGroup(group, tab, query);
  const shown = useMemo(() => (key: SettingKey) => match === "all" || match?.has(key) === true, [match]);
  if (!match) return null;
  return (
    <Shown.Provider value={shown}>
      <section className="threaded-tabbox" data-found="">
        <h5 className="threaded-found-title">
          <span>{tab === group.title ? tab : `${tab} › ${group.title}`}</span>
          {/* Only what the find box shows: a reset must not reach settings the reader cannot see. */}
          <GroupReset keys={match === "all" ? group.keys : group.keys.filter((key) => match.has(key))} />
        </h5>
        <GroupBody id={group.id} />
      </section>
    </Shown.Provider>
  );
}

const PART_SHOWN: Record<Part, (key: SettingKey) => boolean> = { behavior: (key) => partOf(key) === "behavior", layout: (key) => partOf(key) === "layout" };

/** One titled box of a group: its Behavior settings or its Layout ones. */
function PartBox({ part, id }: { part: Part; id: GroupId }) {
  return (
    <InPartOf.Provider value={part}>
      <Shown.Provider value={PART_SHOWN[part]}>
        <section className="threaded-tabbox threaded-part" data-part={part} aria-label={PART_TITLES[part]}>
          <h5 className="threaded-part-title">
            {PART_ICONS[part]}
            <span>{PART_TITLES[part]}</span>
          </h5>
          {part === "layout" ? <NeedsNote id={id} /> : null}
          <GroupBody id={id} />
        </section>
      </Shown.Provider>
    </InPartOf.Provider>
  );
}

const GROUPS: readonly PanelGroup[] = PANEL.flatMap((page): readonly PanelGroup[] => page.groups);

/** Names the Behavior switches that are off while settings in this Layout box wait on them. */
function NeedsNote({ id }: { id: GroupId }) {
  const { values } = useSettings();
  const group = GROUPS.find((item) => item.id === id);
  if (!group) return null;
  const off = [...new Set(group.keys.flatMap((key) => (partOf(key) === "layout" ? (NEEDS[key] ?? []) : [])))].filter((key) => !readBoolean(values, key as BooleanKey));
  if (off.length === 0) return null;
  const names = off.map((key) => (SETTINGS[key] as { short?: string; label: string }).short ?? SETTINGS[key].label);
  return <p className="threaded-needs-note">Greyed until {names.join(" and ")} {names.length === 1 ? "is" : "are"} on, in Behavior above.</p>;
}

/** The rail, the open page's tabs and their box. `head` draws the title bar around the find box, which searches every page. */
function Content({ head }: { head: (find: ReactNode) => ReactNode }) {
  const rpc = useRpc<typeof rpcContract>();
  const [tab, setTabState] = useState<PanelTab>(lastTab);
  const [inner, setInner] = useState(lastInner);
  const [query, setQuery] = useState("");
  const setTab = (next: PanelTab) => {
    lastTab = next;
    setTabState(next);
    setQuery("");
  };
  const pickInner = (id: GroupId) => {
    lastInner[tab] = id;
    setInner({ ...lastInner });
  };
  // A jump while the panel is already open moves it.
  useEffect(() => {
    const jump = () => {
      setTabState(lastTab);
      setInner({ ...lastInner });
      setQuery("");
    };
    jumps.add(jump);
    return () => void jumps.delete(jump);
  }, []);
  // The settings page can open with no list on the page, so the saved state may not be loaded.
  useEffect(() => {
    if (!store.listMounted()) rpc.call("state", {}).then(store.load, () => undefined);
  }, [rpc]);
  const finding = query.trim() !== "";
  const page = PAGES.find((item) => item.tab === tab) ?? PAGES[0]!;
  const group = page.groups.find((item) => item.id === inner[page.tab]) ?? page.groups[0]!;
  const anything = !finding || PAGES.some((item) => item.groups.some((candidate) => matchGroup(candidate, item.tab, query)));
  const find = (
    <div className="threaded-panel-find">
      <SearchIcon />
      <input
        type="search"
        aria-label="Find a setting"
        placeholder="Find a setting"
        spellCheck={false}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || !query) return;
          event.stopPropagation();
          event.preventDefault();
          setQuery("");
        }}
      />
    </div>
  );
  return (
    <>
      {head(find)}
      <div className="threaded-panel-body">
        <div className="threaded-rail" role="tablist" aria-orientation="vertical" aria-label="Settings pages">
          {PAGES.map((item) => (
            <button key={item.tab} type="button" role="tab" aria-selected={!finding && item.tab === page.tab} onClick={() => setTab(item.tab)}>
              {RAIL_ICONS[item.tab]}
              <span>{item.tab}</span>
            </button>
          ))}
        </div>
        <div className="threaded-page">
          {finding ? (
            <>
              {PAGES.flatMap((item) => item.groups.map((candidate) => <FoundGroup key={candidate.id} group={candidate} tab={item.tab} query={query} />))}
              {anything ? null : <p className="threaded-panel-none">No setting matches</p>}
            </>
          ) : (
            <div className="threaded-tabset">
              <div className="threaded-subtabs" data-single={page.groups.length > 1 ? undefined : ""} role={page.groups.length > 1 ? "tablist" : undefined} aria-label={page.groups.length > 1 ? page.tab : undefined}>
                {page.groups.length > 1
                  ? page.groups.map((item) => (
                      <button key={item.id} type="button" role="tab" aria-selected={item.id === group.id} onClick={() => pickInner(item.id)}>
                        {item.title}
                      </button>
                    ))
                  : null}
                <span className="threaded-subtabs-end"><GroupReset keys={group.keys} /></span>
              </div>
              <div className="threaded-parts" role="tabpanel" aria-label={group.title}>
                {partsOf(group).map((part) => (
                  <PartBox key={`${group.id}:${part}`} part={part} id={group.id} />
                ))}
              </div>
              {group.about ? <p className="threaded-tab-about">{group.about}</p> : null}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

const KEEP = 48;
const clamp = (x: number, y: number, width: number) => ({ x: Math.min(innerWidth - KEEP, Math.max(KEEP - width, x)), y: Math.min(innerHeight - KEEP, Math.max(0, y)) });

function Floating() {
  const box = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState(() => {
    const rect = document.querySelector("[data-page-scroll-viewport]")?.getBoundingClientRect();
    return rect && rect.width > 0 ? { x: rect.left + 16, y: rect.top + 16 } : { x: 16, y: 64 };
  });
  const grab = useRef<{ dx: number; dy: number; width: number } | null>(null);
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      // An Escape a field inside used (the find box clearing) is not one for the panel.
      if (event.key === "Escape" && !event.defaultPrevented) setPanelOpen(false);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);
  const down = (event: ReactPointerEvent<HTMLElement>) => {
    const rect = box.current?.getBoundingClientRect();
    if (!rect || event.button !== 0 || (event.target as HTMLElement).closest("button, input")) return;
    grab.current = { dx: event.clientX - rect.left, dy: event.clientY - rect.top, width: rect.width };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const move = (event: ReactPointerEvent<HTMLElement>) => {
    const held = grab.current;
    if (held) setSpot(clamp(event.clientX - held.dx, event.clientY - held.dy, held.width));
  };
  const up = () => {
    grab.current = null;
  };
  return (
    <div ref={box} className="threaded-panel" role="dialog" aria-label="Threaded settings" style={{ left: spot.x, top: spot.y, "--threaded-panel-top": `${spot.y}px` } as CSSProperties}>
      <Content
        head={(find) => (
          <div className="threaded-titlebar" data-threaded-tip="Drag to move" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
            <b>Threaded settings</b>
            <SaveNote />
            {find}
            <button type="button" aria-label="Close" onClick={() => setPanelOpen(false)}>
              ✕
            </button>
          </div>
        )}
      />
    </div>
  );
}

/** Always on the page, and only a subscription until the panel is opened. */
export function PanelHost() {
  const isOpen = useSyncExternalStore(subscribeOpen, () => open);
  return useMemo(() => (isOpen ? <Floating /> : null), [isOpen]);
}

/** The same settings in bb's settings page, in the page's flow. */
export function SettingsPage() {
  useTooltips();
  return (
    <div className="threaded-panel" data-page="">
      <Content
        head={(find) => (
          <div className="threaded-titlebar" data-page="">
            <b>Settings</b>
            <SaveNote />
            {find}
          </div>
        )}
      />
    </div>
  );
}
