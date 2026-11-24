// The settings, floating over the page from a thread action, and the same content as a section of bb's settings
// page. Mounted only while open. Sliders write the list's custom properties while dragged and save once on release.
import { RAIL_ICONS } from "./PanelIcons";
import { DEMO_MS, getDemoUntil, startDemo, stopDemo, subscribeDemo } from "./demo";
import { previewPhase } from "./phaseLook";
import { ProjectName } from "./Items";
import { useTooltips } from "./tooltip";
import { CARD_ACTIONS, CARD_ROWS, moveCardItem, readCardOff, readCardOrder, withCardOff, type CardAction, type CardRow } from "./cardLayout";
import { Spinner } from "./Spinner";
import { titleColors } from "./layout";
import { createPortal } from "react-dom";
import { createContext, Fragment, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentType, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { experimental_useSidebarThreads, useRpc, useSettings } from "@get-bb/plugin-sdk/app";
import type { ImportPreview, rpcContract } from "../server";
import { store } from "./threads";
import { PANEL, matchGroup, sliderTicks, type GroupId, type PanelGroup, type PanelTab, type SettingKey, STATE_WORDS } from "./panelLayout";
import { FADE_STOPS, fadeStopLabel, ALL_PROJECTS, DEFAULT_SECTIONS, SETTINGS, TEXT_TARGETS, isTextValue, readBoolean, readChoice, readNumber, readText, type TextKey, type TextTarget, type BooleanKey, type ChoiceKey, type NumberKey, type SectionConfig } from "./shared";
import { DESCRIBED, helpFor, type HelpNote } from "./panelHelp";
import { SearchIcon } from "./SearchIcon";
import { Pair, SectionRows } from "./SectionRows";

// The tab stays where it was when the panel is opened again.
let lastTab: PanelTab = "Sidebar";
const lastInner: Partial<Record<PanelTab, GroupId>> = {};

type PanelPage = { tab: PanelTab; groups: readonly (PanelGroup & { id: GroupId })[] };
const PAGES = PANEL as readonly PanelPage[];
// Their name says it all, so they carry no (?).
const NO_HELP = /(Slant|Size)$/;

/** Which settings the find box leaves showing in the group being drawn. */
const Shown = createContext<(key: SettingKey) => boolean>(() => true);
function found<P extends { name: SettingKey }>(Control: ComponentType<P>) {
  return function FoundControl(props: P) {
    return useContext(Shown)(props.name) ? <Control {...props} /> : null;
  };
}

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

const VARS: Partial<Record<NumberKey, string>> = { projectRuleAlpha: "--threaded-project-rule-alpha", projectRuleLiveAlpha: "--threaded-project-rule-live-alpha", rowActiveAlpha: "--threaded-row-active-alpha", rowHoverAlpha: "--threaded-row-hover-alpha", rowHeight: "--threaded-row-height", indent: "--threaded-indent", projectSize: "--threaded-project-size", sectionSize: "--threaded-section-size", threadSize: "--threaded-thread-size" };
const previewVar = (key: NumberKey, value: number) => {
  if (key === "phaseSpeed" || key === "phaseStrength" || key === "phaseGlowSize" || key === "phaseFade") return previewPhase(key, value);
  const name = VARS[key];
  if (name) document.querySelectorAll<HTMLElement>(".threaded-list").forEach((list) => list.style.setProperty(name, `${value}${SETTINGS[key].unit === "%" ? "%" : "px"}`));
};

function Switch({ on, label, disabled, onChange }: { on: boolean; label: string; disabled?: boolean; onChange: () => void }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} className="threaded-switch" onClick={onChange} />;
}

const HELP_WIDTH = 300;
const HELP_GAP = 22;

/** A (?) whose note is a styled card, drawn only while it is pointed at or focused. */
function Help({ title, note }: { title: string; note: HelpNote }) {
  const [spot, setSpot] = useState<{ left: number; top: number; arrow: number; flipped: boolean } | null>(null);
  const id = useId();
  const card = useRef<HTMLDivElement>(null);
  // A long note can reach past the window: measured once it is drawn, and the arrow stays on the icon.
  useLayoutEffect(() => {
    const node = card.current;
    if (!node || !spot) return;
    const top = Math.max(8, Math.min(spot.top, innerHeight - node.offsetHeight - 8));
    if (top === spot.top) return;
    node.style.top = `${top}px`;
    node.style.setProperty("--threaded-help-arrow", `${spot.arrow + spot.top - top}px`);
  }, [spot]);
  const show = (node: HTMLElement) => {
    const rect = node.getBoundingClientRect();
    // Clear of the pointer, on whichever side has room; the arrow stays on the icon when the card is pushed up.
    const flipped = rect.right + HELP_GAP + HELP_WIDTH + 8 > innerWidth;
    const top = Math.max(8, Math.min(rect.top - 8, innerHeight - 120));
    setSpot({ left: flipped ? Math.max(8, rect.left - HELP_GAP - HELP_WIDTH) : rect.right + HELP_GAP, top, arrow: rect.top + rect.height / 2 - top, flipped });
  };
  return (
    <>
      <button
        type="button"
        className="threaded-help"
        aria-label={`About ${title}`}
        aria-describedby={spot ? id : undefined}
        onPointerEnter={(event) => show(event.currentTarget)}
        onPointerLeave={() => setSpot(null)}
        onFocus={(event) => show(event.currentTarget)}
        onBlur={() => setSpot(null)}
      >
        ?
      </button>
      {spot
        ? createPortal(
            <div ref={card} id={id} role="tooltip" className="threaded-help-card" data-flipped={spot.flipped || undefined} style={{ left: spot.left, top: spot.top, "--threaded-help-arrow": `${spot.arrow}px` } as CSSProperties}>
              <b>{title}</b>
              {note.lead ? <p>{note.lead}</p> : null}
              {note.points ? (
                <dl>
                  {note.points.map(([term, text]) => (
                    <Fragment key={term}>
                      <dt>{term}</dt>
                      <dd>{text}</dd>
                    </Fragment>
                  ))}
                </dl>
              ) : null}
              {note.note ? <small>{note.note}</small> : null}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

function Label({ title, help, about }: { title: string; help?: HelpNote | string; about?: string }) {
  return (
    <div className="threaded-opt-label">
      <div className="threaded-opt-head">
        <b>{title}</b>
        {help ? <Help title={title} note={typeof help === "string" ? { lead: help } : help} /> : null}
      </div>
      {about ? <p className="threaded-opt-about">{about}</p> : null}
    </div>
  );
}

const labelOf = (name: SettingKey) => {
  const { short, label } = SETTINGS[name] as { short?: string; label: string };
  if (NO_HELP.test(name)) return <Label title={short ?? label} />;
  const note = helpFor(name);
  if (!DESCRIBED.has(name)) return <Label title={short ?? label} help={note} />;
  // The sentence is on the row, so the (?) only opens when it has more to say.
  return <Label title={short ?? label} about={note.lead} help={note.points || note.note ? { ...note, lead: "" } : undefined} />;
};

const Toggle = found(ToggleControl);
function ToggleControl({ name, indent, dim }: { name: BooleanKey; indent?: boolean; dim?: boolean }) {
  const rpc = useRpc<typeof rpcContract>();
  const { values } = useSettings();
  const on = readBoolean(values, name);
  const { short } = SETTINGS[name];
  const write = (value: boolean) => {
    if (value !== on) void rpc.call("set_setting", { key: name, value }).catch(() => undefined);
  };
  const toggle = <Switch on={on} label={short} disabled={dim} onChange={() => write(!on)} />;
  return (
    <div className="threaded-opt" data-indent={indent || undefined} data-dim={dim || undefined}>
      {labelOf(name)}
      <span className="threaded-opt-end">
        <span className="threaded-segment threaded-state" role="radiogroup" aria-label={short}>
          {STATE_WORDS[name].map((word, index) => (
            <button key={word} type="button" role="radio" aria-checked={on === (index === 0)} disabled={dim} onClick={() => write(index === 0)}>
              {word}
            </button>
          ))}
        </span>
        <span className="threaded-state-switch">{toggle}</span>
      </span>
    </div>
  );
}

function SearchControls() {
  const { values } = useSettings();
  const off = !readBoolean(values, "searchBox");
  return (
    <>
      <Toggle name="searchBox" />
      <Segment name="searchPlace" dim={off && !readBoolean(values, "noticesBox")} />
    </>
  );
}

function NoticeControls() {
  const { values } = useSettings();
  const off = !readBoolean(values, "noticesBox");
  return (
    <>
      <Toggle name="noticesBox" />
      <Toggle name="noticesTwoRows" indent dim={off} />
      <TextColor name="noticesColor" target="notices" indent dim={off} />
      <Slider name="noticesTipWidth" indent dim={off} />
    </>
  );
}

const ACTION_NAMES: Record<CardAction, string> = { float: "Float", pin: "Pin", super: "Super Pin", settle: "Settle", rename: "Rename", split: "Split", more: "More" };
const ROW_NAMES: Record<CardRow, string> = { actions: "Actions", title: "Title", times: "Activity", location: "Location", messages: "Messages", composer: "Composer", ports: "Ports" };
/** The switch behind each row of the card; the title is always there. */
const ROW_SWITCH: Record<CardRow, BooleanKey | null> = { actions: "hoverActions", title: null, times: "hoverTimes", location: "hoverLocation", messages: "hoverReply", composer: "hoverComposer", ports: "hoverPorts" };

/** Rows that can be shown or left out and moved up or down. */
function OrderList<T extends string>({ name, items, names, isOn, canSwitch, setOn, move, dim }: { name: SettingKey; items: readonly T[]; names: Record<T, string>; isOn: (item: T) => boolean; canSwitch?: (item: T) => boolean; setOn: (item: T, on: boolean) => void; move: (index: number, by: -1 | 1) => void; dim?: boolean }) {
  if (!useContext(Shown)(name)) return null;
  return (
    <div className="threaded-order-list" data-dim={dim || undefined}>
      {items.map((item, index) => {
        const title = names[item];
        return (
          <div key={item} className="threaded-order-line">
            <b>{title}</b>
            {canSwitch && !canSwitch(item) ? <small>Always shown</small> : <Pair name={`${title}: Shown or Hidden`} first="Shown" second="Hidden" on={isOn(item)} dim={dim} pick={(on) => setOn(item, on)} />}
            <span className="threaded-order">
              <button type="button" aria-label={`Move ${title} up`} disabled={dim || index === 0} onClick={() => move(index, -1)}>
                ↑
              </button>
              <button type="button" aria-label={`Move ${title} down`} disabled={dim || index === items.length - 1} onClick={() => move(index, 1)}>
                ↓
              </button>
            </span>
          </div>
        );
      })}
    </div>
  );
}

function ActionControls() {
  const rpc = useRpc<typeof rpcContract>();
  const { values } = useSettings();
  const off = !readBoolean(values, "hoverCard") || !readBoolean(values, "hoverActions");
  const order = readCardOrder(readText(values, "hoverActionOrder"), CARD_ACTIONS);
  const left = readCardOff(readText(values, "hoverActionsOff"), CARD_ACTIONS);
  return (
    <>
      <Toggle name="hoverActions" dim={!readBoolean(values, "hoverCard")} />
      <Toggle name="hoverActionLabels" indent dim={off} />
      <Toggle name="hoverActionsInBar" indent dim={off} />
      <OrderList
        name="hoverActionOrder"
        items={order}
        names={ACTION_NAMES}
        dim={off}
        isOn={(action: CardAction) => !left.has(action)}
        setOn={(action: CardAction, on) => void rpc.call("set_text", { key: "hoverActionsOff", value: withCardOff(left, action, !on) }).catch(() => undefined)}
        move={(index, by) => void rpc.call("set_text", { key: "hoverActionOrder", value: moveCardItem(order, index, by).join(",") }).catch(() => undefined)}
      />
    </>
  );
}

function OpeningControls() {
  const { values } = useSettings();
  const off = !readBoolean(values, "hoverCard");
  return (
    <>
      <Toggle name="hoverCard" />
      <Toggle name="hoverProjects" indent dim={off} />
      <Toggle name="hoverChildCards" indent dim={off} />
      <Toggle name="hoverAbovePins" indent dim={off} />
      <Slider name="hoverDelay" indent dim={off} />
      <Slider name="hoverWidth" indent dim={off} />
    </>
  );
}

function CardContent() {
  const { values } = useSettings();
  const rpc = useRpc<typeof rpcContract>();
  const off = !readBoolean(values, "hoverCard");
  const order = readCardOrder(readText(values, "hoverSectionOrder"), CARD_ROWS);
  return (
    <>
      <OrderList
        name="hoverSectionOrder"
        items={order}
        names={ROW_NAMES}
        dim={off}
        canSwitch={(row: CardRow) => ROW_SWITCH[row] !== null}
        isOn={(row: CardRow) => {
          const key = ROW_SWITCH[row];
          return key === null || readBoolean(values, key);
        }}
        setOn={(row: CardRow, on) => {
          const key = ROW_SWITCH[row];
          if (key) void rpc.call("set_setting", { key, value: on }).catch(() => undefined);
        }}
        move={(index, by) => void rpc.call("set_text", { key: "hoverSectionOrder", value: moveCardItem(order, index, by).join(",") }).catch(() => undefined)}
      />
      <Toggle name="hoverChanges" dim={off} />
      <Toggle name="hoverFamily" dim={off} />
      <Toggle name="hoverListProject" indent dim={off || !readBoolean(values, "hoverFamily")} />
      <Toggle name="hoverListThread" indent dim={off || !readBoolean(values, "hoverFamily")} />
      <Slider name="hoverListView" indent dim={off || !readBoolean(values, "hoverFamily")} />
    </>
  );
}

function TimelineControls() {
  const { values } = useSettings();
  const card = readBoolean(values, "hoverCard");
  const off = !card || !readBoolean(values, "hoverReply");
  return (
    <>
      <Toggle name="hoverReply" dim={!card} />
      <Slider name="hoverMessages" indent dim={off} />
      <Segment name="hoverMessagesUnit" indent dim={off} />
      <Slider key={readChoice(values, "hoverMessagesUnit")} name={readChoice(values, "hoverMessagesUnit") === "pixels" ? "hoverMessagesHeight" : "hoverMessagesView"} indent dim={off} />
      <Slider name="hoverMessageLines" indent dim={off} />
      <Toggle name="hoverMessageTip" indent dim={off} />
    </>
  );
}

function KeptControls() {
  const { values } = useSettings();
  const off = !readBoolean(values, "hoverCard");
  return (
    <>
      <Toggle name="hoverComposer" dim={off} />
      <Slider name="hoverComposerRows" indent dim={off || !readBoolean(values, "hoverComposer")} />
    </>
  );
}

const CAP_KEYS = {
  sections: { on: "capSections", unit: "capUnit", view: "capView", pixels: "capPixels" },
  children: { on: "capChildren", unit: "capChildUnit", view: "capChildView", pixels: "capChildPixels" },
} as const;

function GroupReset({ keys }: { keys: readonly SettingKey[] }) {
  const rpc = useRpc<typeof rpcContract>();
  const { values } = useSettings();
  const bag = values as Record<string, unknown>;
  if (!keys.some((key) => bag[key] !== undefined && bag[key] !== SETTINGS[key].default)) return null;
  return (
    <button
      type="button"
      className="threaded-group-reset"
      data-threaded-tip="Back to this tab's defaults"
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        void rpc.call("reset", { keys: [...keys] }).catch(() => undefined);
      }}
    >
      Reset
    </button>
  );
}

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
          <GroupReset keys={group.keys} />
        </h5>
        <GroupBody id={group.id} />
      </section>
    </Shown.Provider>
  );
}

const TextColor = found(TextColorControl);
/** What the notifications box shows with no colour picked, as the hex a colour input needs. */
function noticeDefaultHex(): string | null {
  const dock = document.querySelector(".threaded-dock");
  const paint = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!dock || !paint) return null;
  const sample = document.createElement("span");
  sample.style.background = "var(--threaded-dock-surface)";
  dock.append(sample);
  paint.fillStyle = getComputedStyle(sample).backgroundColor;
  sample.remove();
  paint.fillRect(0, 0, 1, 1);
  const [red, green, blue] = paint.getImageData(0, 0, 1, 1).data;
  return `#${[red, green, blue].map((part) => (part ?? 0).toString(16).padStart(2, "0")).join("")}`;
}

function TextColorControl({ name, target, indent, dim }: { name: TextKey; target: TextTarget | "fade" | "row-active" | "row-hover" | "notices"; indent?: boolean; dim?: boolean }) {
  const rpc = useRpc<typeof rpcContract>();
  const { values } = useSettings();
  const saved = readText(values, name);
  const input = useRef<HTMLInputElement>(null);
  const swatch = useMemo(() => saved || (target === "notices" ? noticeDefaultHex() : null) || "#808080", [saved, target]);
  const variable = `--threaded-${target}-color`;
  const paint = (value: string) => document.querySelectorAll<HTMLElement>(target === "notices" ? ".threaded-dock" : ".threaded-list").forEach((list) => (value ? list.style.setProperty(variable, value) : list.style.removeProperty(variable)));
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
      {labelOf(name)}
      <span className="threaded-color">
        {saved ? (
          <button type="button" aria-label="Back to the theme's colour" data-threaded-tip="Back to the theme's colour" onClick={() => save("")}>
            ✕
          </button>
        ) : (
          <span className="threaded-color-source">Theme</span>
        )}
        <input ref={input} type="color" aria-label={SETTINGS[name].label} key={swatch} defaultValue={swatch} onInput={(event) => paint(event.currentTarget.value)} />
      </span>
    </div>
  );
}

/** Shows every thread outside Settled as working for a few seconds, to judge the animations on the whole list. */
function DemoButton() {
  const until = useSyncExternalStore(subscribeDemo, getDemoUntil);
  return (
    <div className="threaded-opt">
      <div className="threaded-opt-text">
        <b>Try them out</b>
        <span>Every thread outside Settled shows as working. Nothing is saved.</span>
      </div>
      <button type="button" className="threaded-reset" onClick={() => (until ? stopDemo() : startDemo())}>
        {until ? "Stop" : `Animate all for ${DEMO_MS / 1000}s`}
      </button>
    </div>
  );
}

const SPEED_STOPS = [25, 50, 75, 100, 125, 150, 200, 250, 300] as const;

/** The phasing animation's own controls, nested under its switch. */
function PhaseControls() {
  const { values } = useSettings();
  const off = !readBoolean(values, "phaseLines");
  return (
    <>
      <Segment name="phaseVariant" indent dim={off} />
      <Segment name="phaseStyle" indent dim={off} />
      <Slider name="phaseSpeed" stops={SPEED_STOPS} label={(value) => `${value}%`} indent dim={off} />
      <Slider name="phaseStrength" indent dim={off} />
      <Slider name="phaseFade" indent dim={off} />
      <Toggle name="phaseGlow" indent dim={off} />
      <Slider name="phaseGlowSize" indent dim={off || !readBoolean(values, "phaseGlow")} />
    </>
  );
}

/** Each spinner drawn live, so the choice is made by looking at them. */
function SpinnerPick() {
  const rpc = useRpc<typeof rpcContract>();
  const { values } = useSettings();
  const value = readChoice(values, "spinner");
  const { label, options, experimental_optionLabels: labels } = SETTINGS.spinner;
  return (
    <div className="threaded-opt" data-stack="">
      {labelOf("spinner")}
      <div className="threaded-spinner-picks" role="radiogroup" aria-label={label}>
        {options.map((option) => (
          <button key={option} type="button" role="radio" aria-checked={option === value} className="threaded-spinner-pick" onClick={() => void rpc.call("set_choice", { key: "spinner", value: option }).catch(() => undefined)}>
            <span className="threaded-spinner-sample"><Spinner look={option} /></span>
            {(labels as Record<string, string>)[option]}
          </button>
        ))}
      </div>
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

const FontName = found(FontNameControl);
function FontNameControl({ name, dim }: { name: TextKey; dim?: boolean }) {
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
    <div className="threaded-opt" data-indent="" data-dim={dim || undefined}>
      {labelOf(name)}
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

/** The working line's strength, under its switch. */
function LiveLineSlider() {
  const { values } = useSettings();
  return <Slider name="projectRuleLiveAlpha" indent dim={!readBoolean(values, "projectRuleLive")} />;
}

function StickToggle() {
  const { values } = useSettings();
  return <Toggle name="stickWorking" dim={!readBoolean(values, "capSections") && !readBoolean(values, "capChildren")} />;
}

function SuperControls() {
  const { values } = useSettings();
  const off = !readBoolean(values, "superPinsOn");
  return (
    <>
      <Toggle name="superPinsOn" />
      <Toggle name="superTitle" indent dim={off} />
      <Toggle name="superStubs" indent dim={off} />
    </>
  );
}

function NeedsTitleToggle() {
  const { values } = useSettings();
  return <Toggle name="needsTitle" indent dim={!readBoolean(values, "needsYou")} />;
}

/** The stop closest to a saved value, so a value saved between stops still lands on the track. */
const nearestStop = (stops: readonly number[], value: number) =>
  stops.reduce((best, stop, index) => (Math.abs(stop - value) < Math.abs(stops[best]! - value) ? index : best), 0);

const Slider = found(SliderControl);
function SliderControl({ name, indent, dim, stops, label }: { name: NumberKey; indent?: boolean; dim?: boolean; stops?: readonly number[]; label?: (value: number) => string }) {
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
  const { short, min, max, unit } = SETTINGS[name];
  const shown = draft ?? saved;
  const ticks = stops ? sliderTicks(0, stops.length - 1) : sliderTicks(min, max);
  return (
    <div className="threaded-opt" data-indent={indent || undefined} data-dim={dim || undefined}>
      {labelOf(name)}
      <div className="threaded-slide">
        <span className="threaded-track">
        <input
          ref={input}
          type="range"
          aria-label={short}
          disabled={dim}
          min={stops ? 0 : min}
          max={stops ? stops.length - 1 : max}
          value={stops ? nearestStop(stops, shown) : shown}
          onChange={(event) => {
            const position = Number(event.target.value);
            const value = stops ? stops[position]! : position;
            setDraft(value);
            previewVar(name, value);
          }}
        />
        <span className="threaded-ticks" aria-hidden="true">
          {ticks.map((tick) => (
            <i key={tick.value} style={{ "--threaded-tick": tick.at } as CSSProperties}>{stops ? (label ? label(stops[tick.value]!) : stops[tick.value]) : tick.value}</i>
          ))}
        </span>
        </span>
        <output>
          {label ? label(shown) : shown}
          {label ? null : unit}
        </output>
      </div>
    </div>
  );
}

const Segment = found(SegmentControl);
function SegmentControl({ name, indent, dim }: { name: ChoiceKey; indent?: boolean; dim?: boolean }) {
  const rpc = useRpc<typeof rpcContract>();
  const { values } = useSettings();
  const value = readChoice(values, name);
  const { short, options, experimental_optionLabels: labels } = SETTINGS[name];
  // Many choices get the row's full width under their label, so they stay on one line.
  return (
    <div className="threaded-opt" data-stack={options.length > 4 ? "" : undefined} data-indent={indent || undefined} data-dim={dim || undefined}>
      {labelOf(name)}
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
  const saved = useSyncExternalStore(store.subscribeSaved, store.getSaved);
  const own = saved.projects.sections[ALL_PROJECTS];
  const write = (value: SectionConfig | null) => {
    store.apply({ kind: "sections", projectId: ALL_PROJECTS, value });
    rpc.call("sections", { projectId: ALL_PROJECTS, value }).catch(() => rpc.call("state", {}).then(store.load, () => undefined));
  };
  return (
    <>
      <div className="threaded-opt">
        <Label title="Project Sections" about="The defaults for every project. To give one project its own, open it under Your Projects." />
        <button type="button" className="threaded-reset" disabled={!own} onClick={() => write(null)}>
          Reset
        </button>
      </div>
      <SectionRows config={own ?? DEFAULT_SECTIONS} write={write} />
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
        <button type="button" aria-label={`Set ${name}'s colour back to From Project Title`} data-threaded-tip="Back to From Project Title" onClick={() => save(null)}>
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
function ProjectManage({ projectId, name }: { projectId: string; name: string }) {
  const rpc = useRpc<typeof rpcContract>();
  const [title, setTitle] = useState(name);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = (work: Promise<unknown>) => {
    setBusy(true);
    setError(null);
    work.then(() => setTyped(""), (failure: unknown) => setError(failure instanceof Error ? failure.message : "That did not work")).finally(() => setBusy(false));
  };
  return (
    <div className="threaded-manage">
      <b>Name</b>
      <div>
        <input aria-label={`New name for ${name}`} value={title} onChange={(event) => setTitle(event.target.value)} />
        <button type="button" className="threaded-reset" disabled={busy || !title.trim() || title.trim() === name} onClick={() => run(rpc.call("project_rename", { projectId, name: title }))}>
          Rename
        </button>
      </div>
      <b>Remove Project</b>
      <div>
        <input aria-label={`Type ${name} to remove it`} placeholder={`Type ${name} to confirm`} value={typed} onChange={(event) => setTyped(event.target.value)} />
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
  const { projects } = experimental_useSidebarThreads();
  const saved = useSyncExternalStore(store.subscribeSaved, store.getSaved);
  const [open, setOpen] = useState<string | null>(null);
  const seededColors = useMemo(() => titleColors(projects, saved.projects.colors), [projects, saved.projects.colors]);
  return (
    <div className="threaded-accordion">
      {projects.map((project) => (
        <ProjectFold
          key={project.id}
          project={project}
          open={open === project.id}
          toggle={() => setOpen(open === project.id ? null : project.id)}
          color={saved.projects.colors[project.id]}
          seeded={seededColors.get(project.id)}
        />
      ))}
    </div>
  );
}

/** One project: its name and whether it is listed on the line, everything else inside. */
function ProjectFold({ project, open, toggle, color, seeded }: { project: { id: string; name: string; isPersonal: boolean }; open: boolean; toggle: () => void; color: string | undefined; seeded: string | undefined }) {
  const rpc = useRpc<typeof rpcContract>();
  const saved = useSyncExternalStore(store.subscribeSaved, store.getSaved);
  const { omitted, sections } = saved.projects;
  const shown = !omitted.includes(project.id);
  const own = sections[project.id];
  const setShown = (on: boolean) => {
    store.apply({ kind: "omitted", ids: on ? omitted.filter((id) => id !== project.id) : [...omitted, project.id] });
    rpc.call("omit", { projectId: project.id, on: !on }).catch(() => rpc.call("state", {}).then(store.load, () => undefined));
  };
  const writeSections = (value: SectionConfig | null) => {
    store.apply({ kind: "sections", projectId: project.id, value });
    rpc.call("sections", { projectId: project.id, value }).catch(() => rpc.call("state", {}).then(store.load, () => undefined));
  };
  return (
    <div className="threaded-acc" data-open={open || undefined}>
      <div className="threaded-acc-head">
        <button type="button" className="threaded-acc-toggle" aria-expanded={open} onClick={toggle}>
          <span className="threaded-acc-chevron" aria-hidden />
          <span className="threaded-acc-dot" style={{ background: color ?? seeded ?? "currentColor" }} />
          <span className="threaded-acc-name"><ProjectName name={project.name} /></span>
          {own ? <small>Custom Sections</small> : null}
        </button>
        <Pair name={`${project.name}: Shown or Hidden`} first="Shown" second="Hidden" on={shown} pick={setShown} />
      </div>
      {open ? (
        <div className="threaded-acc-body">
          <div className="threaded-opt">
            <Label title="Colour" about="Marks this project's rows and lines." />
            <ColorPick projectId={project.id} name={project.name} color={color} seeded={seeded} />
          </div>
          <div className="threaded-opt">
            <Label title="Sections" about={own ? "This project has its own sections." : "Follows the Project Sections defaults."} />
            <Pair name={`${project.name}: Default or Custom sections`} first="Default" second="Custom" on={!own} pick={(useDefault) => writeSections(useDefault ? null : (sections[ALL_PROJECTS] ?? DEFAULT_SECTIONS))} />
          </div>
          {own ? <SectionRows config={own} write={writeSections} /> : null}
          {project.isPersonal ? null : <ProjectManage projectId={project.id} name={project.name} />}
        </div>
      ) : null}
    </div>
  );
}

function GroupBody({ id }: { id: GroupId }) {
  switch (id) {
    case "general":
      return (
        <>
          <Toggle name="groupDivider" />
          <Toggle name="showMenu" />
        </>
      );
    case "search":
      return <SearchControls />;
    case "notifications":
      return <NoticeControls />;
    case "fade":
      return <FadeControls />;
    case "motion":
      return (
        <>
          <SpinnerPick />
          <Toggle name="foldMotion" />
          <DemoButton />
        </>
      );
    case "phasing":
      return (
        <>
          <Toggle name="phaseLines" />
          <PhaseControls />
          <DemoButton />
        </>
      );
    case "needs":
      return (
        <>
          <Toggle name="needsYou" />
          <NeedsTitleToggle />
        </>
      );
    case "super":
      return (
        <SuperControls />
      );
    case "title":
      return (
        <>
          <Toggle name="projectIcons" />
          <Toggle name="showCounts" />
          <Slider name="projectRuleAlpha" />
          <Toggle name="projectRuleLive" />
          <LiveLineSlider />
          <TextControls target="project" />
        </>
      );
    case "sections":
      return (
        <>
          <SectionsTab />
          <Segment name="activeSort" />
          <Toggle name="sectionNames" />
          <CapControls {...CAP_KEYS.sections} />
        </>
      );
    case "sectionText":
      return <TextControls target="section" />;
    case "projects":
      return <ProjectsShown />;
    case "rows":
      return (
        <>
          <Segment name="density" />
          <Slider name="rowHeight" />
          <Slider name="indent" />
          <Toggle name="rowButtons" />
          <Toggle name="showPorts" />
          <StickToggle />
        </>
      );
    case "highlights":
      return (
        <>
          <TextColor name="rowActiveColor" target="row-active" />
          <Slider name="rowActiveAlpha" />
          <TextColor name="rowHoverColor" target="row-hover" />
          <Slider name="rowHoverAlpha" />
        </>
      );
    case "children":
      return (
        <>
          <Toggle name="guideLines" />
          <Toggle name="expandOnChild" />
          <Toggle name="countNested" />
          <CapControls {...CAP_KEYS.children} />
        </>
      );
    case "text":
      return <TextControls target="thread" />;
    case "opening":
      return <OpeningControls />;
    case "actions":
      return <ActionControls />;
    case "content":
      return <CardContent />;
    case "timeline":
      return <TimelineControls />;
    case "kept":
      return <KeptControls />;
    case "settling":
      return (
        <>
          <Toggle name="cleanOnSettle" />
          <Toggle name="autoSettleMerged" />
          <Toggle name="autoSettleQuiet" />
          <QuietDays />
        </>
      );
    case "collapsing":
      return (
        <>
          <Toggle name="autoCollapse" />
          <CollapseAfter />
        </>
      );
    case "data":
      return (
        <>
          <ImportRow />
          <ResetAll />
        </>
      );
  }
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
              <section className="threaded-tabbox" role="tabpanel" aria-label={group.title}>
                <GroupBody key={group.id} id={group.id} />
              </section>
              {group.about ? <p className="threaded-tab-about">{group.about}</p> : null}
            </div>
          )}
        </div>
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

function CollapseAfter() {
  const { values } = useSettings();
  return <Slider name="autoCollapseHours" stops={FADE_STOPS} label={fadeStopLabel} indent dim={!readBoolean(values, "autoCollapse")} />;
}

function QuietDays() {
  const { values } = useSettings();
  return <Slider name="autoSettleDays" indent dim={!readBoolean(values, "autoSettleQuiet")} />;
}

/** Asks once more, since it undoes every choice in this panel. */
function ResetAll() {
  const rpc = useRpc<typeof rpcContract>();
  const [asking, setAsking] = useState(false);
  return (
    <div className="threaded-opt">
      <div className="threaded-opt-text">
        <b>All settings</b>
        <span>Back to the defaults. Pins, Settled, order and project colours are kept</span>
      </div>
      {asking ? (
        <span className="threaded-reset-ask">
          <button type="button" className="threaded-reset" onClick={() => setAsking(false)}>Cancel</button>
          <button
            type="button"
            className="threaded-reset"
            data-danger=""
            onClick={() => {
              setAsking(false);
              void rpc.call("reset", {}).catch(() => undefined);
            }}
          >
            Reset All
          </button>
        </span>
      ) : (
        <button type="button" className="threaded-reset" onClick={() => setAsking(true)}>Reset</button>
      )}
    </div>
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
            {find}
          </div>
        )}
      />
    </div>
  );
}
