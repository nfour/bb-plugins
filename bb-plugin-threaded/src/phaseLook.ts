// The phasing animation's settings, as custom properties and attributes on the page's root element. Pure, so it is
// tested; `applyPhaseLook` is the one place that writes them. The root, because phasing also runs in hover cards and
// kept cards, which are outside the list.
import { SETTINGS, readBoolean, readChoice, readNumber } from "./shared.ts";

type Values = Record<string, unknown> | undefined;

/** One full cycle at Speed 100%. */
export const PHASE_SECONDS = 2.4;
/** Stepped cycles change colour about this many times a second: a slow fade looks the same at a quarter of the frames. */
const STEPS_PER_SECOND = 7.5;
/** How far into the cycle each row below lags in the Wave variant. */
const WAVE_STEP_MS = 90;

export type PhaseLook = { vars: Record<string, string>; attrs: Record<string, string> };

export function phaseLook(values: Values): PhaseLook {
  const vars: Record<string, string> = {};
  const attrs: Record<string, string> = {};
  const speed = readNumber(values as never, "phaseSpeed");
  const style = readChoice(values as never, "phaseStyle");
  const seconds = PHASE_SECONDS * (100 / Math.max(1, speed));
  if (speed !== SETTINGS.phaseSpeed.default) vars["--threaded-phase-duration"] = `${round(seconds)}s`;
  if (style === "smooth") vars["--threaded-phase-timing"] = SMOOTH;
  else if (speed !== SETTINGS.phaseSpeed.default) vars["--threaded-phase-timing"] = `steps(${Math.max(4, Math.round(seconds * STEPS_PER_SECOND))})`;
  const strength = readNumber(values as never, "phaseStrength");
  if (strength !== SETTINGS.phaseStrength.default) {
    // Strength is how far the colour falls at the cycle's low point: 60% keeps 40% of it, as before the setting.
    vars["--threaded-phase-low"] = `${100 - strength}%`;
    vars["--threaded-phase-icon-low"] = String(round(Math.max(0, 1 - strength / 100 * 0.92)));
  }
  const variant = readChoice(values as never, "phaseVariant");
  if (variant === "beat" || variant === "blink") {
    for (const name of PHASE_NAMES) vars[`--threaded-phase-${name}`] = `threaded-phase-${name}-${variant}`;
  }
  if (variant === "wave") {
    attrs["data-threaded-phase-wave"] = "";
    vars["--threaded-phase-wave-step"] = `${WAVE_STEP_MS}ms`;
  }
  if (readBoolean(values as never, "phaseGlow")) attrs["data-threaded-phase-glow"] = "";
  const glow = readNumber(values as never, "phaseGlowSize");
  if (glow !== SETTINGS.phaseGlowSize.default) vars["--threaded-phase-glow-size"] = `${glowRadius(glow)}px`;
  const fade = readNumber(values as never, "phaseFade");
  if (fade !== SETTINGS.phaseFade.default) vars["--threaded-phase-fade"] = `${fade}ms`;
  return { vars, attrs };
}

/** The keyframes each variant has its own copy of. */
// Two words split so the build does not read them as utility classes.
export const PHASE_NAMES = ["guide", "edge", "ri" + "ng", "ask", "icon"];
const SMOOTH = "ease-" + "in-out";

/** How far the glow spreads: 0% a faint half pixel, 30% about 2px, 100% 6px. */
export const glowRadius = (strength: number) => round(0.5 + strength * 0.055);

const round = (value: number) => Math.round(value * 100) / 100;

const written = { vars: [] as string[], attrs: [] as string[] };

/** Writes the look onto `root`, clearing whatever the last look wrote and this one does not. */
export function applyPhaseLook(root: HTMLElement, look: PhaseLook) {
  for (const name of written.vars) if (!(name in look.vars)) root.style.removeProperty(name);
  for (const name of written.attrs) if (!(name in look.attrs)) root.removeAttribute(name);
  for (const [name, value] of Object.entries(look.vars)) root.style.setProperty(name, value);
  for (const [name, value] of Object.entries(look.attrs)) root.setAttribute(name, value);
  written.vars = Object.keys(look.vars);
  written.attrs = Object.keys(look.attrs);
}

/** The settings the look reads, so a change to anything else does not rewrite it. */
export const PHASE_KEYS = ["phaseSpeed", "phaseStrength", "phaseStyle", "phaseVariant", "phaseGlow"] as const;

let lastValues: Values = {};

/** Writes the saved look on the page's root. */
export function applyPhaseValues(values: Values) {
  lastValues = values ?? {};
  applyPhaseLook(document.documentElement, phaseLook(lastValues));
}

/** A slider's value shown before it is saved; the saved look comes back with the next `applyPhaseValues`. */
export function previewPhase(key: "phaseSpeed" | "phaseStrength" | "phaseGlowSize" | "phaseFade", value: number) {
  applyPhaseLook(document.documentElement, phaseLook({ ...lastValues, [key]: value }));
}

/** How long a path that stopped working keeps its lit shape while it fades; 0 when the reader asks for less motion. */
export function phaseFadeMs() {
  if (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches) return 0;
  return readNumber(lastValues as never, "phaseFade");
}
