// The settings, floating over the page from a thread action, and the same content as a section of bb's settings
// page. Mounted only while open. Sliders write the list's custom properties while dragged and save once on release.
import { titleColors } from "./layout";
import { Fragment, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { experimental_useSidebarThreads, useRpc, useSettings } from "@get-bb/plugin-sdk/app";
import type { ImportPreview, rpcContract } from "../server";
import { store } from "./List";
import { FADE_STOPS, fadeStopIndex, fadeStopLabel, ALL_PROJECTS, DEFAULT_SECTIONS, SECTIONS, SETTINGS, TEXT_TARGETS, isTextValue, readBoolean, readChoice, readNumber, readText, type TextKey, type TextTarget, type BooleanKey, type ChoiceKey, type NumberKey, type Section, type SectionConfig } from "./shared";

const TITLES: Record<Section, string> = { pinned: "Pinned", working: "Working", active: "Active", settled: "Settled" };
const TABS = ["Look", "Text", "Hover Card", "Scrolling", "Sections", "Behaviour"] as const;
type Tab = (typeof TABS)[number];

let open = false;
const listeners = new Set<() => void>();
export function setPanelOpen(next: boolean) {
  if (next === open) return;
  open = next;
  listeners.forEach((listener) => listener());
}
const subscribeOpen = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

const VARS: Partial<Record<NumberKey, string>> = { rowHeight: "--threaded-row-height", indent: "--threaded-indent", projectSize: "--threaded-project-size", sectionSize: "--threaded-section-size", threadSize: "--threaded-thread-size" };
const previewVar = (key: NumberKey, value: number) => {
  const name = VARS[key];
  if (name) document.querySelectorAll<HTMLElement>(".threaded-list").forEach((list) => list.style.setProperty(name, `${value}px`));
};

function Switch({ on, label, disabled, onChange }: { on: boolean; label: string; disabled?: boolean; onChange: () => void }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} className="threaded-switch" onClick={onChange} />;
}

function Toggle({ name, indent, dim }: { name: BooleanKey; indent?: boolean; dim?: boolean }) {
  const rpc = useRpc<typeof rpcContract>();
  const { values } = useSettings();
  const on = readBoolean(values, name);
  const { short, hint } = SETTINGS[name];
  return (
    <div className="threaded-opt" data-indent={indent || undefined} data-dim={dim || undefined}>
      <div className="threaded-opt-text">
        <b>{short}</b>
        <span>{hint}</span>
      </div>
      <Switch on={on} label={short} disabled={dim} onChange={() => void rpc.call("set_setting", { key: name, value: !on }).catch(() => undefined)} />
    </div>
  );
}

function SearchControls() {
  const { values } = useSettings();
  const off = !readBoolean(values, "searchBox");
  return (
    <>
      <Toggle name="searchBox" />
      <Segment name="searchPlace" indent dim={off} />
    </>
  );
}

function HoverTab() {
  const { values } = useSettings();
  const off = !readBoolean(values, "hoverCard");
  return (
    <>
      <Group title="Opening">
        <Toggle name="hoverCard" />
        <Toggle name="hoverProjects" indent dim={off} />
        <Toggle name="hoverAbovePins" indent dim={off} />
        <Slider name="hoverDelay" indent dim={off} />
        <Slider name="hoverWidth" indent dim={off} />
      </Group>
      <Group title="On The Card">
        <Toggle name="hoverActions" indent dim={off} />
        <Toggle name="hoverTimes" indent dim={off} />
        <Toggle name="hoverLocation" indent dim={off} />
        <Toggle name="hoverAgent" indent dim={off} />
        <Toggle name="hoverChanges" indent dim={off} />
        <Toggle name="hoverReply" indent dim={off} />
        <Slider name="hoverMessages" indent dim={off || !readBoolean(values, "hoverReply")} />
        <Slider name="hoverMessagesHeight" indent dim={off || !readBoolean(values, "hoverReply")} />
        <Slider name="hoverMessageLines" indent dim={off || !readBoolean(values, "hoverReply")} />
        <Toggle name="hoverMessageTip" indent dim={off || !readBoolean(values, "hoverReply")} />
        <Toggle name="hoverComposer" indent dim={off} />
        <Toggle name="hoverFamily" indent dim={off} />
        <Toggle name="hoverPorts" indent dim={off} />
      </Group>
    </>
  );
}

/** A titled, foldable group of settings. */
function Group({ title, closed, children }: { title: string; closed?: boolean; children: ReactNode }) {
  return (
    <details className="threaded-group" open={!closed}>
      <summary>{title}</summary>
      <div className="threaded-group-body">{children}</div>
    </details>
  );
}

function TextColor({ name, target, indent, dim }: { name: TextKey; target: TextTarget | "fade"; indent?: boolean; dim?: boolean }) {
  const rpc = useRpc<typeof rpcContract>();
  const { values } = useSettings();
  const saved = readText(values, name);
  const input = useRef<HTMLInputElement>(null);
  const variable = `--threaded-${target}-color`;
  const paint = (value: string) => document.querySelectorAll<HTMLElement>(".threaded-list").forEach((list) => (value ? list.style.setProperty(variable, value) : list.style.removeProperty(variable)));
  const save = (value: string) => {
    paint(value);
    rpc.call("set_text", { key: name, value }).catch(() => paint(saved));
  };
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    const element = input.current;
    const commit = () => {
      if (element) saveRef.current(element.value);
    };
    element?.addEventListener("change", commit);
    return () => element?.removeEventListener("change", commit);
  }, []);
  return (
    <div className="threaded-opt" data-indent={indent || undefined} data-dim={dim || undefined}>
      <div className="threaded-opt-text">
        <b>{SETTINGS[name].short}</b>
        <span>{SETTINGS[name].hint}</span>
      </div>
      <span className="threaded-color">
        {saved ? (
          <button type="button" aria-label="Back to the theme's colour" title="Back to the theme's colour" onClick={() => save("")}>
            ✕
          </button>
        ) : (
          <span className="threaded-color-source">Theme</span>
        )}
        <input ref={input} type="color" aria-label={SETTINGS[name].label} key={saved || "theme"} defaultValue={saved || "#808080"} onInput={(event) => paint(event.currentTarget.value)} />
      </span>
    </div>
  );
}

/** The fade's switch with its colour and duration nested under it. */
function FadeControls() {
  const { values } = useSettings();
  const off = !readBoolean(values, "activityFade");
  return (
    <>
      <Toggle name="activityFade" />
      <TextColor name="fadeColor" target="fade" indent dim={off} />
      <Slider name="fadeHours" stops={FADE_STOPS} label={fadeStopLabel} indent dim={off} />
    </>
  );
}

function FontName({ name, dim }: { name: TextKey; dim?: boolean }) {
  const rpc = useRpc<typeof rpcContract>();
  const { values } = useSettings();
  const saved = readText(values, name);
  const [draft, setDraft] = useState(saved);
  useEffect(() => setDraft(saved), [saved]);
  const valid = isTextValue(name, draft);
  const commit = () => {
    if (valid && draft !== saved) void rpc.call("set_text", { key: name, value: draft.trim() }).catch(() => setDraft(saved));
  };
  return (
    <div className="threaded-opt" data-stack="" data-indent="" data-dim={dim || undefined}>
      <div className="threaded-opt-text">
        <b>{SETTINGS[name].short}</b>
        <span>{SETTINGS[name].hint}</span>
      </div>
      <input
        className="threaded-font-name"
        aria-label={SETTINGS[name].label}
        aria-invalid={!valid || undefined}
        spellCheck={false}
        placeholder="Fira Code"
        value={draft}
        disabled={dim}
        maxLength={80}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit();
        }}
      />
    </div>
  );
}

function TextControls({ target }: { target: TextTarget }) {
  const { values } = useSettings();
  const keys = TEXT_TARGETS[target];
  return (
    <>
      <TextColor name={keys.color} target={target} />
      <Segment name={keys.font} />
      {readChoice(values, keys.font) === "custom" ? <FontName name={keys.fontName} /> : null}
      <Slider name={keys.size} />
      <Segment name={keys.weight} />
      <Segment name={keys.letters} />
      <Toggle name={keys.slant} />
    </>
  );
}

function CapControls({ on, unit, view, pixels }: { on: BooleanKey; unit: ChoiceKey; view: NumberKey; pixels: NumberKey }) {
  const { values } = useSettings();
  const off = !readBoolean(values, on);
  return (
    <>
      <Toggle name={on} />
      <Segment name={unit} indent dim={off} />
      <Slider key={readChoice(values, unit)} name={readChoice(values, unit) === "pixels" ? pixels : view} indent dim={off} />
    </>
  );
}

function StickToggle() {
  const { values } = useSettings();
  return <Toggle name="stickWorking" dim={!readBoolean(values, "capSections") && !readBoolean(values, "capChildren")} />;
}

function PhaseToggle() {
  const { values } = useSettings();
  return <Toggle name="phaseLines" indent dim={!readBoolean(values, "guideLines")} />;
}

function Slider({ name, indent, dim, stops, label }: { name: NumberKey; indent?: boolean; dim?: boolean; stops?: readonly number[]; label?: (value: number) => string }) {
  const rpc = useRpc<typeof rpcContract>();
  const { values } = useSettings();
  const saved = readNumber(values, name);
  const [draft, setDraft] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef({ draft, saved });
  latest.current = { draft, saved };
  useEffect(() => {
    if (draft !== null && draft === saved) setDraft(null);
  }, [draft, saved]);
  useEffect(() => {
    const element = input.current;
    const commit = () => {
      const { draft: value, saved: stored } = latest.current;
      if (value === null) return;
      if (value === stored) return setDraft(null);
      rpc.call("set_number", { key: name, value }).catch(() => {
        previewVar(name, latest.current.saved);
        setDraft(null);
      });
    };
    // React's onChange fires on every step; the native event fires on release.
    element?.addEventListener("change", commit);
    return () => element?.removeEventListener("change", commit);
  }, [rpc, name]);
  const { short, hint, min, max, unit } = SETTINGS[name];
  const shown = draft ?? saved;
  return (
    <div className="threaded-opt" data-stack="" data-indent={indent || undefined} data-dim={dim || undefined}>
      <div className="threaded-opt-text">
        <b>{short}</b>
        <span>{hint}</span>
      </div>
      <div className="threaded-slide">
        <input
          ref={input}
          type="range"
          aria-label={short}
          disabled={dim}
          min={stops ? 0 : min}
          max={stops ? stops.length - 1 : max}
          value={stops ? fadeStopIndex(shown) : shown}
          onChange={(event) => {
            const position = Number(event.target.value);
            const value = stops ? stops[position]! : position;
            setDraft(value);
            previewVar(name, value);
          }}
        />
        <output>
          {label ? label(shown) : shown}
          {label ? null : unit}
        </output>
      </div>
    </div>
  );
}

function Segment({ name, indent, dim }: { name: ChoiceKey; indent?: boolean; dim?: boolean }) {
  const rpc = useRpc<typeof rpcContract>();
  const { values } = useSettings();
  const value = readChoice(values, name);
  const { short, hint, options, experimental_optionLabels: labels } = SETTINGS[name];
  return (
    <div className="threaded-opt" data-stack="" data-indent={indent || undefined} data-dim={dim || undefined}>
      <div className="threaded-opt-text">
        <b>{short}</b>
        <span>{hint}</span>
      </div>
      <div className="threaded-segment" role="radiogroup" aria-label={short}>
        {options.map((option) => (
          <button key={option} type="button" role="radio" aria-checked={option === value} disabled={dim} onClick={() => void rpc.call("set_choice", { key: name, value: option }).catch(() => undefined)}>
            {(labels as Record<string, string>)[option]}
          </button>
        ))}
      </div>
    </div>
  );
}

function SectionsTab() {
  const rpc = useRpc<typeof rpcContract>();
  const { projects } = experimental_useSidebarThreads();
  const saved = useSyncExternalStore(store.subscribeSaved, store.getSaved);
  const [scope, setScope] = useState<string>(ALL_PROJECTS);
  const configs = saved.projects.sections;
  const own = configs[scope];
  const config: SectionConfig = own ?? configs[ALL_PROJECTS] ?? DEFAULT_SECTIONS;
  const write = (value: SectionConfig | null) => {
    store.apply({ kind: "sections", projectId: scope, value });
    rpc.call("sections", { projectId: scope, value }).catch(() => rpc.call("state", {}).then(store.load, () => undefined));
  };
  const flip = (list: "off" | "folded", section: Section) =>
    write({ ...config, [list]: config[list].includes(section) ? config[list].filter((item) => item !== section) : [...config[list], section] });
  const move = (index: number, by: number) => {
    const order = [...config.order];
    const [section] = order.splice(index, 1);
    order.splice(index + by, 0, section!);
    write({ ...config, order });
  };
  return (
    <>
      <div className="threaded-opt" data-stack="">
        <div className="threaded-opt-text">
          <b>Applies to</b>
          <span>{scope === ALL_PROJECTS ? "Every project without its own sections" : own ? "This project's own sections" : "Follows All projects until changed"}</span>
        </div>
        <div className="threaded-scope">
          <select aria-label="Applies to" value={scope} onChange={(event) => setScope(event.target.value)}>
            <option value={ALL_PROJECTS}>All projects</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
                {configs[project.id] ? " (own)" : ""}
              </option>
            ))}
          </select>
          <button type="button" className="threaded-reset" disabled={!own} onClick={() => write(null)}>
            {scope === ALL_PROJECTS ? "Default" : "Follow all"}
          </button>
        </div>
      </div>
      <div className="threaded-sections">
        <div className="threaded-sections-head">
          <span>Section</span>
          <span>Shown</span>
          <span>Folded</span>
          <span>Order</span>
        </div>
        {config.order.map((section, index) => {
          const shown = !config.off.includes(section);
          return (
            <div key={section} className="threaded-section-row" data-dim={shown ? undefined : ""}>
              <b>{TITLES[section]}</b>
              <Switch on={shown} label={`Show ${TITLES[section]}`} onChange={() => flip("off", section)} />
              <Switch on={config.folded.includes(section)} label={`${TITLES[section]} starts folded`} disabled={!shown} onChange={() => flip("folded", section)} />
              <span className="threaded-order">
                <button type="button" aria-label={`Move ${TITLES[section]} up`} disabled={index === 0} onClick={() => move(index, -1)}>
                  ↑
                </button>
                <button type="button" aria-label={`Move ${TITLES[section]} down`} disabled={index === SECTIONS.length - 1} onClick={() => move(index, 1)}>
                  ↓
                </button>
              </span>
            </div>
          );
        })}
      </div>
    </>
  );
}

/** A project's colour: the native picker, saved when it closes, with a clear button once one is set. */
export function ColorPick({ projectId, name, color, seeded }: { projectId: string; name: string; color: string | undefined; seeded: string | undefined }) {
  const rpc = useRpc<typeof rpcContract>();
  const input = useRef<HTMLInputElement>(null);
  const save = (next: string | null) => {
    store.apply({ kind: "color", projectId, color: next });
    rpc.call("project_color", { projectId, color: next }).catch(() => rpc.call("state", {}).then(store.load, () => undefined));
  };
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    const element = input.current;
    // React's onChange fires on every step of the picker; the native event fires when it closes.
    const commit = () => {
      if (element) saveRef.current(element.value);
    };
    element?.addEventListener("change", commit);
    return () => element?.removeEventListener("change", commit);
  }, []);
  return (
    <span className="threaded-color">
      {color ? (
        <button type="button" aria-label={`Set ${name}'s colour back to From Project Title`} title="Back to From Project Title" onClick={() => save(null)}>
          ✕
        </button>
      ) : (
        <span className="threaded-color-source">From Project Title</span>
      )}
      <input ref={input} type="color" aria-label={`${name}'s colour`} key={color ?? seeded ?? "none"} defaultValue={color ?? seeded ?? "#808080"} />
    </span>
  );
}

/** Rename, or remove once its name is typed. */
function ProjectManage({ projectId, name, close }: { projectId: string; name: string; close: () => void }) {
  const rpc = useRpc<typeof rpcContract>();
  const [title, setTitle] = useState(name);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = (work: Promise<unknown>) => {
    setBusy(true);
    setError(null);
    work.then(close, (failure: unknown) => setError(failure instanceof Error ? failure.message : "That did not work")).finally(() => setBusy(false));
  };
  return (
    <div className="threaded-manage">
      <div>
        <input aria-label={`New name for ${name}`} value={title} onChange={(event) => setTitle(event.target.value)} />
        <button type="button" className="threaded-reset" disabled={busy || !title.trim() || title.trim() === name} onClick={() => run(rpc.call("project_rename", { projectId, name: title }))}>
          Rename
        </button>
      </div>
      <div>
        <input aria-label={`Type ${name} to remove it`} placeholder={`Type ${name} to remove`} value={typed} onChange={(event) => setTyped(event.target.value)} />
        <button type="button" className="threaded-reset" data-danger="" disabled={busy || typed !== name} onClick={() => run(rpc.call("project_remove", { projectId, confirmation: typed }))}>
          Remove
        </button>
      </div>
      {error ? <span role="alert">{error}</span> : null}
    </div>
  );
}

/** Which projects the list shows. */
function ProjectsShown() {
  const rpc = useRpc<typeof rpcContract>();
  const { projects } = experimental_useSidebarThreads();
  const saved = useSyncExternalStore(store.subscribeSaved, store.getSaved);
  const omitted = saved.projects.omitted;
  const [managing, setManaging] = useState<string | null>(null);
  const seededColors = useMemo(() => titleColors(projects, saved.projects.colors), [projects, saved.projects.colors]);
  return (
    <div className="threaded-opt" data-stack="">
      <div className="threaded-opt-text">
        <b>Projects</b>
        <span>Colour starts From Project Title and marks the project's rows; switched off, a project leaves the list and its threads are untouched</span>
      </div>
      <div className="threaded-projects">
        {projects.map((project) => {
          const shown = !omitted.includes(project.id);
          return (
            <Fragment key={project.id}>
            <div className="threaded-project-row">
              <span>{project.name}</span>
              <button type="button" className="threaded-more" aria-label={`Manage ${project.name}`} aria-expanded={managing === project.id} onClick={() => setManaging(managing === project.id ? null : project.id)}>
                ⋯
              </button>
              <ColorPick projectId={project.id} name={project.name} color={saved.projects.colors[project.id]} seeded={seededColors.get(project.id)} />
              <Switch
                on={shown}
                label={`Show ${project.name}`}
                onChange={() => {
                  store.apply({ kind: "omitted", ids: shown ? [...omitted, project.id] : omitted.filter((id) => id !== project.id) });
                  rpc.call("omit", { projectId: project.id, on: shown }).catch(() => rpc.call("state", {}).then(store.load, () => undefined));
                }}
              />
            </div>
            {managing === project.id ? <ProjectManage projectId={project.id} name={project.name} close={() => setManaging(null)} /> : null}
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}

function Content() {
  const rpc = useRpc<typeof rpcContract>();
  const [tab, setTab] = useState<Tab>("Look");
  // The settings page can open with no list on the page, so the saved state may not be loaded.
  useEffect(() => {
    if (!store.listMounted()) rpc.call("state", {}).then(store.load, () => undefined);
  }, [rpc]);
  return (
    <>
      <div className="threaded-tabs" role="tablist">
        {TABS.map((name) => (
          <button key={name} type="button" role="tab" aria-selected={tab === name} onClick={() => setTab(name)}>
            {name}
          </button>
        ))}
      </div>
      <div className="threaded-page">
        {tab === "Look" && (
          <>
            <Group title="Rows">
              <Segment name="density" />
              <Slider name="rowHeight" />
              <Slider name="indent" />
            </Group>
            <Group title="Search">
              <SearchControls />
            </Group>
            <Group title="Guide Lines">
              <Toggle name="guideLines" />
              <PhaseToggle />
            </Group>
            <Group title="On Each Row">
              <Toggle name="projectIcons" />
              <Toggle name="sectionNames" />
              <Toggle name="showCounts" />
              <Toggle name="rowButtons" />
              <Toggle name="showPorts" />
            </Group>
            <Group title="Projects">
              <ProjectsShown />
            </Group>
          </>
        )}
        {tab === "Text" && (
          <>
            <Group title="Activity Fade">
              <FadeControls />
            </Group>
            <Group title="Project Titles">
              <TextControls target="project" />
            </Group>
            <Group title="Section Names" closed>
              <TextControls target="section" />
            </Group>
            <Group title="Thread Titles" closed>
              <TextControls target="thread" />
            </Group>
          </>
        )}
        {tab === "Hover Card" && <HoverTab />}
        {tab === "Scrolling" && (
          <>
            <Group title="Long Sections">
              <CapControls on="capSections" unit="capUnit" view="capView" pixels="capPixels" />
            </Group>
            <Group title="Long Child Lists">
              <CapControls on="capChildren" unit="capChildUnit" view="capChildView" pixels="capChildPixels" />
            </Group>
            <Group title="While Scrolling">
              <StickToggle />
            </Group>
            <Group title="Motion">
              <Toggle name="foldMotion" />
            </Group>
          </>
        )}
        {tab === "Sections" && (
          <>
            <Group title="Order">
              <Segment name="activeSort" />
            </Group>
            <Group title="Per Project">
              <SectionsTab />
            </Group>
            <Group title="Top Of The List">
              <Toggle name="needsYou" />
              <Toggle name="superStubs" />
            </Group>
          </>
        )}
        {tab === "Behaviour" && (
          <>
            <Group title="Settling">
              <Toggle name="cleanOnSettle" />
              <Toggle name="autoSettleMerged" />
              <Toggle name="autoSettleQuiet" />
              <QuietDays />
            </Group>
            <Group title="Interface">
              <Toggle name="showMenu" />
            </Group>
            <Group title="Data">
              <ImportRow />
            </Group>
          </>
        )}
      </div>
    </>
  );
}

/** BB Sidebar's settled threads and order, brought over once when the reader presses the button. */
function ImportRow() {
  const rpc = useRpc<typeof rpcContract>();
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    rpc.call("import_preview", {}).then(
      (next) => {
        if (live) setPreview(next);
      },
      () => {
        if (live) setFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, [rpc]);
  if (failed || !preview?.available) return null;
  const { done, settled, ordered, skipped } = preview;
  const text = done ? "Already imported" : `${settled} settled, ${ordered} in manual order${skipped ? `, ${skipped} no longer here` : ""}`;
  return (
    <div className="threaded-opt">
      <div className="threaded-opt-text">
        <b>Import from BB Sidebar</b>
        <span>{text}. Read once; BB Sidebar is not changed</span>
      </div>
      <button
        type="button"
        className="threaded-reset"
        disabled={busy || done || settled + ordered === 0}
        onClick={() => {
          setBusy(true);
          rpc.call("import_apply", {}).then(setPreview, () => setFailed(true)).finally(() => setBusy(false));
        }}
      >
        Import
      </button>
    </div>
  );
}

function QuietDays() {
  const { values } = useSettings();
  return <Slider name="autoSettleDays" indent dim={!readBoolean(values, "autoSettleQuiet")} />;
}

function ResetAll() {
  const rpc = useRpc<typeof rpcContract>();
  return (
    <button type="button" className="threaded-reset" onClick={() => void rpc.call("reset", {}).catch(() => undefined)}>
      Reset
    </button>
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
      if (event.key === "Escape") setPanelOpen(false);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);
  const down = (event: ReactPointerEvent<HTMLElement>) => {
    const rect = box.current?.getBoundingClientRect();
    if (!rect || event.button !== 0 || (event.target as HTMLElement).closest("button")) return;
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
      <div className="threaded-titlebar" title="Drag to move" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <b>Threaded settings</b>
        <ResetAll />
        <button type="button" aria-label="Close" onClick={() => setPanelOpen(false)}>
          ✕
        </button>
      </div>
      <Content />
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
  return (
    <div className="threaded-panel" data-page="">
      <div className="threaded-titlebar" data-page="">
        <b>Settings</b>
        <ResetAll />
      </div>
      <Content />
    </div>
  );
}
