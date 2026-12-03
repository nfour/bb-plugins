import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import {
  HEIGHT_RANGES,
  HEIGHT_UNITS,
  LOOK_DEFAULTS,
  LOOK_TEXT,
  NUMBER_RANGES,
  clampHeight,
  convertHeight,
  isColor,
  isFontName,
  lookVars,
  type HeightUnit,
  type Look,
  type NumberKey,
} from "./look";
import { useLook } from "./options";

/** Paints `look` onto every box on the page at once: a control previews with this while it is dragged, and saves when it is let go. */
function preview(look: Look) {
  const vars = lookVars(look);
  for (const host of document.querySelectorAll<HTMLElement>(".open-thinking-box")) {
    for (const [name, value] of Object.entries(vars)) {
      if (value === null) host.style.removeProperty(name);
      else host.style.setProperty(name, value);
    }
  }
}

function Opt({ title, help, off, stack, children }: { title: string; help: string; off: boolean; stack?: boolean; children: ReactNode }) {
  return (
    <div className="open-thinking-opt" data-off={off ? "" : undefined} data-stack={stack ? "" : undefined}>
      <div className="open-thinking-opt-text">
        <b>{title}</b>
        <span>{help}</span>
      </div>
      {children}
    </div>
  );
}

/** Which field of the look a numeric setting is. */
const FIELD = { boxSize: "size", boxAlpha: "alpha", boxMargin: "margin" } as const;

/** A slider with steps that previews while it is dragged and saves once, when it is let go. */
function Slide({ name, off }: { name: NumberKey; off: boolean }) {
  const rpc = useRpc<typeof rpcContract>();
  const look = useLook();
  const saved = look[FIELD[name]];
  const [value, setValue] = useState(saved);
  useEffect(() => setValue(saved), [saved]);
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef({ value, look, saved });
  latest.current = { value, look, saved };
  useEffect(() => {
    const element = input.current;
    const commit = () => {
      const now = latest.current;
      if (now.value !== now.saved)
        void rpc.call("set_number", { key: name, value: now.value }).catch(() => {
          preview(now.look);
          setValue(now.saved);
        });
    };
    element?.addEventListener("change", commit);
    return () => element?.removeEventListener("change", commit);
  }, [rpc, name]);
  const range = NUMBER_RANGES[name];
  return (
    <Opt title={LOOK_TEXT[name].label} help={LOOK_TEXT[name].help} off={off} stack>
      <div className="open-thinking-slide">
        <input
          ref={input}
          type="range"
          className="open-thinking-range"
          aria-label={LOOK_TEXT[name].label}
          disabled={off}
          min={range.min}
          max={range.max}
          step={range.step}
          value={value}
          onChange={(event) => {
            const next = Number(event.target.value);
            setValue(next);
            preview({ ...look, [FIELD[name]]: next });
          }}
        />
        <output data-changed={value !== LOOK_DEFAULTS[name] ? "" : undefined} title={`Default ${LOOK_DEFAULTS[name]}${range.unit}`}>
          {value}
          {range.unit}
        </output>
      </div>
    </Opt>
  );
}

function FontRow({ off }: { off: boolean }) {
  const rpc = useRpc<typeof rpcContract>();
  const saved = useLook().font;
  const [draft, setDraft] = useState(saved);
  useEffect(() => setDraft(saved), [saved]);
  const valid = isFontName(draft);
  const commit = () => {
    if (valid && draft.trim() !== saved) void rpc.call("set_text", { key: "boxFont", value: draft.trim() }).catch(() => setDraft(saved));
  };
  return (
    <Opt title={LOOK_TEXT.boxFont.label} help={LOOK_TEXT.boxFont.help} off={off}>
      <input
        className="open-thinking-text-input"
        aria-label={LOOK_TEXT.boxFont.label}
        aria-invalid={!valid || undefined}
        spellCheck={false}
        placeholder="Fira Code"
        value={draft}
        disabled={off}
        maxLength={80}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => event.key === "Enter" && commit()}
      />
    </Opt>
  );
}

function ColorRow({ off }: { off: boolean }) {
  const rpc = useRpc<typeof rpcContract>();
  const look = useLook();
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef(look);
  latest.current = look;
  const save = (value: string) => {
    if (!isColor(value)) return;
    preview({ ...latest.current, color: value });
    void rpc.call("set_text", { key: "boxColor", value }).catch(() => preview(latest.current));
  };
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    const element = input.current;
    const commit = () => element && saveRef.current(element.value);
    element?.addEventListener("change", commit);
    return () => element?.removeEventListener("change", commit);
  }, []);
  return (
    <Opt title={LOOK_TEXT.boxColor.label} help={LOOK_TEXT.boxColor.help} off={off}>
      <span className="open-thinking-color">
        {look.color ? (
          <button type="button" aria-label="Back to the theme's colour" title="Back to the theme's colour" disabled={off} onClick={() => save("")}>
            ✕
          </button>
        ) : (
          <span className="open-thinking-color-source">Theme</span>
        )}
        <input
          ref={input}
          type="color"
          aria-label={LOOK_TEXT.boxColor.label}
          key={look.color}
          defaultValue={look.color || "#808080"}
          disabled={off}
          onInput={(event) => preview({ ...latest.current, color: event.currentTarget.value })}
        />
      </span>
    </Opt>
  );
}

/** The maximum height: a slider with steps in the chosen unit, and the unit switch (which converts the number for the window as it is). */
function HeightRow({ off }: { off: boolean }) {
  const rpc = useRpc<typeof rpcContract>();
  const look = useLook();
  const [value, setValue] = useState(look.height);
  useEffect(() => setValue(look.height), [look.height]);
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef({ value, look });
  latest.current = { value, look };
  const save = (height: number, unit: HeightUnit) => {
    const next = clampHeight(height, unit);
    const was = latest.current.look;
    preview({ ...was, height: next, heightUnit: unit });
    setValue(next);
    void rpc.call("set_height", { value: next, unit }).catch(() => {
      preview(was);
      setValue(was.height);
    });
  };
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    const element = input.current;
    const commit = () => {
      const now = latest.current;
      if (now.value !== now.look.height) saveRef.current(now.value, now.look.heightUnit);
    };
    element?.addEventListener("change", commit);
    return () => element?.removeEventListener("change", commit);
  }, []);
  const range = HEIGHT_RANGES[look.heightUnit];
  return (
    <Opt title={LOOK_TEXT.boxHeight.label} help={LOOK_TEXT.boxHeight.help} off={off} stack>
      <div className="open-thinking-slide">
        <input
          ref={input}
          type="range"
          className="open-thinking-range"
          aria-label={LOOK_TEXT.boxHeight.label}
          disabled={off}
          min={range.min}
          max={range.max}
          step={range.step}
          value={value}
          onChange={(event) => {
            const next = Number(event.target.value);
            setValue(next);
            preview({ ...look, height: next });
          }}
        />
        <output data-changed={value !== LOOK_DEFAULTS.boxHeight || look.heightUnit !== "px" ? "" : undefined}>
          {value}
          {look.heightUnit}
        </output>
        <span className="open-thinking-units" role="group" aria-label={LOOK_TEXT.boxHeightUnit.label}>
          {HEIGHT_UNITS.map((unit) => (
            <button
              key={unit}
              type="button"
              aria-pressed={look.heightUnit === unit}
              disabled={off}
              onClick={() => look.heightUnit !== unit && save(convertHeight(look.height, look.heightUnit, unit, window.innerHeight), unit)}
            >
              {unit}
            </button>
          ))}
        </span>
      </div>
    </Opt>
  );
}

/** The box's text look: size, font, colour, opacity and height. `off` while the thinking box is off. */
export function LookRows({ off }: { off: boolean }) {
  return (
    <>
      <Slide name="boxSize" off={off} />
      <FontRow off={off} />
      <ColorRow off={off} />
      <Slide name="boxAlpha" off={off} />
      <HeightRow off={off} />
      <Slide name="boxMargin" off={off} />
    </>
  );
}
