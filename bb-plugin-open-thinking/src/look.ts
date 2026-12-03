/**
 * How the thinking box looks, as settings: text size, font, colour and its alpha, the height the text is capped at and
 * the margin under the box. Numbers are sliders with steps; values are snapped to their step. Import-free, like `shared.ts`: the server validates with it and the page paints with it. The box's own
 * stylesheet holds the defaults; `lookVars` returns a custom property only for what differs from them, so a box that is
 * left alone carries none.
 */

export type HeightUnit = "px" | "vh";
export const HEIGHT_UNITS: readonly HeightUnit[] = ["px", "vh"];

/** What the look is until the saved settings say otherwise. */
export const LOOK_DEFAULTS = {
  boxSize: 14,
  boxAlpha: 100,
  boxColor: "",
  boxFont: "",
  boxHeight: 144,
  boxHeightUnit: "px" as HeightUnit,
  /** In px; negative takes back part of BB's own space above the composer. */
  boxMargin: -12,
};

export const NUMBER_RANGES = {
  boxSize: { min: 10, max: 24, step: 1, unit: "px" },
  boxAlpha: { min: 10, max: 100, step: 5, unit: "%" },
  boxMargin: { min: -16, max: 48, step: 2, unit: "px" },
} as const;
export type NumberKey = keyof typeof NUMBER_RANGES;
export const NUMBER_KEYS = Object.keys(NUMBER_RANGES) as [NumberKey, ...NumberKey[]];

export const HEIGHT_RANGES: Record<HeightUnit, { min: number; max: number; step: number }> = {
  px: { min: 60, max: 600, step: 12 },
  vh: { min: 5, max: 60, step: 1 },
};

export type TextKey = "boxColor" | "boxFont";
export const TEXT_KEYS: [TextKey, ...TextKey[]] = ["boxColor", "boxFont"];

/** The labels and one-line helps of the look's settings, for BB's settings page and the panel. */
export const LOOK_TEXT = {
  boxSize: { label: "Thinking box text size", help: "In pixels. BB's own text size until you change it." },
  boxFont: { label: "Thinking box font", help: "The name of any font installed on this device. Empty follows BB's font." },
  boxColor: { label: "Thinking box text colour", help: "Follows the theme until you pick one." },
  boxAlpha: { label: "Thinking box text opacity", help: "How strong the text is, from faint to full." },
  boxHeight: { label: "Thinking box maximum height", help: "Taller text scrolls. In pixels, or as a share of the window's height." },
  boxHeightUnit: { label: "Thinking box height unit", help: "Pixels (px) or a share of the window's height (vh)." },
  boxMargin: { label: "Thinking box bottom margin", help: "The space under the box, in pixels. Below zero takes back part of BB's own space above the composer." },
} as const;

/** `value` held between `min` and `max` and moved to the nearest step counted from `min`. */
export const snap = (value: number, min: number, max: number, step: number): number =>
  Math.min(max, Math.max(min, min + Math.round((value - min) / step) * step));
export const clampNumber = (key: NumberKey, value: number): number => snap(value, NUMBER_RANGES[key].min, NUMBER_RANGES[key].max, NUMBER_RANGES[key].step);
export const clampHeight = (value: number, unit: HeightUnit): number => snap(value, HEIGHT_RANGES[unit].min, HEIGHT_RANGES[unit].max, HEIGHT_RANGES[unit].step);

/** A colour is empty (the theme's) or `#rrggbb`. */
export const isColor = (value: unknown): value is string => typeof value === "string" && (value === "" || /^#[0-9a-fA-F]{6}$/.test(value));
/** A font name is empty or letters, digits, spaces, dots, dashes and underscores: it goes into a stylesheet value, so nothing else. */
export const isFontName = (value: unknown): value is string => typeof value === "string" && (value === "" || /^[\w .-]{1,80}$/.test(value.trim()));
export const isText = (key: TextKey, value: unknown): value is string => (key === "boxColor" ? isColor(value) : isFontName(value));
export const isUnit = (value: unknown): value is HeightUnit => value === "px" || value === "vh";

export interface Look {
  size: number;
  alpha: number;
  color: string;
  font: string;
  height: number;
  heightUnit: HeightUnit;
  margin: number;
}

/** The look the saved settings describe: anything missing or out of range is its default. */
export function lookFrom(values: Record<string, unknown> | undefined): Look {
  const number = (key: NumberKey): number => {
    const value = values?.[key];
    return typeof value === "number" && Number.isFinite(value) ? clampNumber(key, value) : LOOK_DEFAULTS[key];
  };
  const unit = isUnit(values?.boxHeightUnit) ? values.boxHeightUnit : LOOK_DEFAULTS.boxHeightUnit;
  const height = values?.boxHeight;
  const color = values?.boxColor;
  const font = values?.boxFont;
  return {
    size: number("boxSize"),
    alpha: number("boxAlpha"),
    margin: number("boxMargin"),
    color: isColor(color) ? color : "",
    font: isFontName(font) ? font.trim() : "",
    height: typeof height === "number" && Number.isFinite(height) ? clampHeight(height, unit) : unit === "px" ? LOOK_DEFAULTS.boxHeight : 20,
    heightUnit: unit,
  };
}

/** The custom properties a box needs for `look`; `null` for one at its default (the stylesheet's own value stands). */
export function lookVars(look: Look): Record<string, string | null> {
  const tinted = look.color !== "" || look.alpha !== LOOK_DEFAULTS.boxAlpha;
  const base = look.color || "var(--muted-foreground, currentColor)";
  return {
    "--open-thinking-size": look.size === LOOK_DEFAULTS.boxSize ? null : `${look.size}px`,
    "--open-thinking-font": look.font === "" ? null : `"${look.font}", ui-sans-serif, system-ui, sans-serif`,
    "--open-thinking-text": tinted ? `color-mix(in srgb, ${base} ${look.alpha}%, transparent)` : null,
    "--open-thinking-height": look.height === LOOK_DEFAULTS.boxHeight && look.heightUnit === "px" ? null : `${look.height}${look.heightUnit}`,
    "--open-thinking-margin": look.margin === LOOK_DEFAULTS.boxMargin ? null : `${look.margin}px`,
  };
}

/** The same height in the other unit, for the window as it is now. */
export function convertHeight(value: number, from: HeightUnit, to: HeightUnit, windowHeight: number): number {
  if (from === to) return clampHeight(value, to);
  return clampHeight(to === "vh" ? (value / windowHeight) * 100 : (value / 100) * windowHeight, to);
}
