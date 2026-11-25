// The settings panel's shared controls: switches, sliders, segments, colour and font pickers, help notes,
// and the find box they all honour. Sliders preview through custom properties while dragged.
import { previewPhase } from "./phaseLook";
import { createPortal } from "react-dom";
import { createContext, Fragment, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type CSSProperties, type ReactNode } from "react";
import { useRpc, useSettings } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { sliderTicks, type Part, type SettingKey, STATE_WORDS } from "./panelLayout";
import { SETTINGS, isTextValue, readBoolean, readChoice, readNumber, readText, type TextKey, type TextTarget, type BooleanKey, type ChoiceKey, type NumberKey } from "./shared";
import { DESCRIBED, helpFor, type HelpNote } from "./panelHelp";
import { Pair } from "./SectionRows";

// Their name says it all, so they carry no (?).
const NO_HELP = /(Slant|Size)$/;

/** Which settings the find box leaves showing in the group being drawn. */
export const Shown = createContext<(key: SettingKey) => boolean>(() => true);
/** The box a group's body is drawn in; null draws all of it (the find box's results). */
export const InPartOf = createContext<Part | null>(null);
/** Controls that are not settings, drawn only in their own part's box. */
export function InPart({ part, children }: { part: Part; children: ReactNode }) {
  const current = useContext(InPartOf);
  return current === null || current === part ? <>{children}</> : null;
}
export function found<P extends { name: SettingKey }>(Control: ComponentType<P>) {
  return function FoundControl(props: P) {
    return useContext(Shown)(props.name) ? <Control {...props} /> : null;
  };
}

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

export function Label({ title, help, about }: { title: string; help?: HelpNote | string; about?: string }) {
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

export const labelOf = (name: SettingKey) => {
  const { short, label } = SETTINGS[name] as { short?: string; label: string };
  if (NO_HELP.test(name)) return <Label title={short ?? label} />;
  const note = helpFor(name);
  if (!DESCRIBED.has(name)) return <Label title={short ?? label} help={note} />;
  // The sentence is on the row, so the (?) only opens when it has more to say.
  return <Label title={short ?? label} about={note.lead} help={note.points || note.note ? { ...note, lead: "" } : undefined} />;
};

export const Toggle = found(ToggleControl);
function ToggleControl({ name, indent, dim }: { name: BooleanKey; indent?: boolean; dim?: boolean }) {
  const rpc = useRpc<typeof rpcContract>();
  const { values } = useSettings();
  const on = readBoolean(values, name);
  const { short } = SETTINGS[name];
  const write = (value: boolean) => {
    if (value !== on) void rpc.call("set_setting", { key: name, value }).catch(noteSaveFailure);
  };
  const toggle = <Switch on={on} label={short} disabled={dim} onChange={() => write(!on)} />;
  return (
    <div className="threaded-opt" data-indent={indent || undefined} data-dim={dim || undefined} inert={dim || undefined}>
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

/** Rows that can be shown or left out and moved up or down. */
export function OrderList<T extends string>({ name, items, names, isOn, canSwitch, setOn, move, dim }: { name: SettingKey; items: readonly T[]; names: Record<T, string>; isOn: (item: T) => boolean; canSwitch?: (item: T) => boolean; setOn: (item: T, on: boolean) => void; move?: (index: number, by: -1 | 1) => void; dim?: boolean }) {
  if (!useContext(Shown)(name)) return null;
  return (
    <div className="threaded-order-list" data-dim={dim || undefined} inert={dim || undefined}>
      {items.map((item, index) => {
        const title = names[item];
        return (
          <div key={item} className="threaded-order-line">
            <b>{title}</b>
            {canSwitch && !canSwitch(item) ? <small>Always shown</small> : <Pair name={`${title}: Shown or Hidden`} first="Shown" second="Hidden" on={isOn(item)} dim={dim} pick={(on) => setOn(item, on)} />}
            {move ? <span className="threaded-order">
              <button type="button" aria-label={`Move ${title} up`} disabled={dim || index === 0} onClick={() => move(index, -1)}>
                ↑
              </button>
              <button type="button" aria-label={`Move ${title} down`} disabled={dim || index === items.length - 1} onClick={() => move(index, 1)}>
                ↓
              </button>
            </span> : null}
          </div>
        );
      })}
    </div>
  );
}

// One note for every save the panel makes: a failed one says so instead of a switch that will not move.
let saveFailedAt = 0;
const saveListeners = new Set<() => void>();
export function noteSaveFailure() {
  saveFailedAt = Date.now();
  saveListeners.forEach((listener) => listener());
}
const SAVE_NOTE_MS = 4000;
/** "Could not save" for a few seconds after a failed save. */
export function SaveNote() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const listener = () => setTick((tick) => tick + 1);
    saveListeners.add(listener);
    return () => void saveListeners.delete(listener);
  }, []);
  const left = saveFailedAt + SAVE_NOTE_MS - Date.now();
  useEffect(() => {
    if (left <= 0) return;
    const timer = window.setTimeout(() => setTick((tick) => tick + 1), left);
    return () => clearTimeout(timer);
  }, [left > 0, saveFailedAt]);
  return left > 0 ? <span className="threaded-save-note" role="status">Could not save, try again</span> : null;
}

export function GroupReset({ keys }: { keys: readonly SettingKey[] }) {
  const rpc = useRpc<typeof rpcContract>();
  const { values } = useSettings();
  const bag = (values ?? {}) as Record<string, unknown>;
  const changed = keys.filter((key) => bag[key] !== undefined && bag[key] !== SETTINGS[key].default);
  if (changed.length === 0) return null;
  return (
    <button
      type="button"
      className="threaded-group-reset"
      data-threaded-tip={changed.length === 1 ? "Back to its default" : `Back to the defaults: ${changed.length} settings`}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        void rpc.call("reset", { keys: [...keys] }).catch(noteSaveFailure);
      }}
    >
      Reset
    </button>
  );
}

export const TextColor = found(TextColorControl);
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
    rpc.call("set_text", { key: name, value }).catch(() => (noteSaveFailure(), paint(saved)));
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
    <div className="threaded-opt" data-indent={indent || undefined} data-dim={dim || undefined} inert={dim || undefined}>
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

export const FontName = found(FontNameControl);
function FontNameControl({ name, dim }: { name: TextKey; dim?: boolean }) {
  const rpc = useRpc<typeof rpcContract>();
  const { values } = useSettings();
  const saved = readText(values, name);
  const [draft, setDraft] = useState(saved);
  useEffect(() => setDraft(saved), [saved]);
  const valid = isTextValue(name, draft);
  const commit = () => {
    if (valid && draft !== saved) void rpc.call("set_text", { key: name, value: draft.trim() }).catch(() => (noteSaveFailure(), setDraft(saved)));
  };
  return (
    <div className="threaded-opt" data-indent="" data-dim={dim || undefined} inert={dim || undefined}>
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

/** The stop closest to a saved value, so a value saved between stops still lands on the track. */
const nearestStop = (stops: readonly number[], value: number) =>
  stops.reduce((best, stop, index) => (Math.abs(stop - value) < Math.abs(stops[best]! - value) ? index : best), 0);

export const Slider = found(SliderControl);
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
        noteSaveFailure();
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
    <div className="threaded-opt" data-indent={indent || undefined} data-dim={dim || undefined} inert={dim || undefined}>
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

export const Segment = found(SegmentControl);
function SegmentControl({ name, indent, dim }: { name: ChoiceKey; indent?: boolean; dim?: boolean }) {
  const rpc = useRpc<typeof rpcContract>();
  const { values } = useSettings();
  const value = readChoice(values, name);
  const { short, options, experimental_optionLabels: labels } = SETTINGS[name];
  // Many choices get the row's full width under their label, so they stay on one line.
  return (
    <div className="threaded-opt" data-stack={options.length > 4 ? "" : undefined} data-indent={indent || undefined} data-dim={dim || undefined} inert={dim || undefined}>
      {labelOf(name)}
      <div className="threaded-segment" role="radiogroup" aria-label={short}>
        {options.map((option) => (
          <button key={option} type="button" role="radio" aria-checked={option === value} disabled={dim} onClick={() => void rpc.call("set_choice", { key: name, value: option }).catch(noteSaveFailure)}>
            {(labels as Record<string, string>)[option]}
          </button>
        ))}
      </div>
    </div>
  );
}
