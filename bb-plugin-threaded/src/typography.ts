// What the Text settings put on the list: custom properties for values, attributes for the two that CSS keywords carry.
// Only what differs from the default is written, so an untouched list has none of it. Pure.
import { SETTINGS, TEXT_KEYS, TEXT_TARGETS, isTextValue, readBoolean, readChoice, readNumber, readText } from "./shared.ts";

type Values = Record<string, unknown> | undefined;

const STACKS: Record<string, string> = {
  sans: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
  serif: 'ui-serif, Georgia, Cambria, "Times New Roman", serif',
  mono: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
  soft: 'ui-rounded, "SF Pro Rounded", "Nunito", system-ui, sans-serif',
};

/** A typed family name, quoted unless it is already a list or quoted. */
export function fontFamily(choice: string, name: string) {
  if (choice !== "custom") return STACKS[choice] ?? null;
  const typed = name.trim();
  if (!typed || !isTextValue("projectFontName", typed)) return null;
  return /[,"']/.test(typed) ? typed : `"${typed}", system-ui, sans-serif`;
}

/** The Project text settings alone, for a project title drawn outside the list. */
export function projectLook(values: Values): TextLook {
  const { vars, attrs } = textLook(values);
  const only = (from: Record<string, string>, prefix: string) => Object.fromEntries(Object.entries(from).filter(([key]) => key.startsWith(prefix)));
  return { vars: only(vars, "--threaded-project-"), attrs: only(attrs, "data-project-") };
}

export type TextLook = { vars: Record<string, string>; attrs: Record<string, string> };

export function textLook(values: Values): TextLook {
  const vars: Record<string, string> = {};
  const attrs: Record<string, string> = {};
  for (const target of TEXT_KEYS) {
    const keys = TEXT_TARGETS[target];
    const color = readText(values, keys.color);
    if (color) vars[`--threaded-${target}-color`] = color;
    const family = fontFamily(readChoice(values, keys.font), readText(values, keys.fontName));
    if (family) vars[`--threaded-${target}-font`] = family;
    const size = readNumber(values, keys.size);
    if (size !== SETTINGS[keys.size].default) vars[`--threaded-${target}-size`] = `${size}px`;
    const weight = readChoice(values, keys.weight);
    if (weight !== "default") vars[`--threaded-${target}-weight`] = weight;
    const letters = readChoice(values, keys.letters);
    if (letters !== "asis") attrs[`data-${target}-case`] = letters;
    if (readBoolean(values, keys.slant)) attrs[`data-${target}-slant`] = "";
  }
  for (const [variable, color, strength] of [["row-active", "rowActiveColor", "rowActiveAlpha"], ["row-hover", "rowHoverColor", "rowHoverAlpha"]] as const) {
    const chosen = readText(values, color);
    if (chosen) vars[`--threaded-${variable}-color`] = chosen;
    const amount = readNumber(values, strength);
    if (amount !== SETTINGS[strength].default) vars[`--threaded-${variable}-alpha`] = `${amount}%`;
  }
  const ruleAlpha = readNumber(values, "projectRuleAlpha");
  if (ruleAlpha !== SETTINGS.projectRuleAlpha.default) vars["--threaded-project-rule-alpha"] = `${ruleAlpha}%`;
  const liveAlpha = readNumber(values, "projectRuleLiveAlpha");
  if (liveAlpha !== SETTINGS.projectRuleLiveAlpha.default) vars["--threaded-project-rule-live-alpha"] = `${liveAlpha}%`;
  if (!readBoolean(values, "projectRuleLive")) attrs["data-project-rule-quiet"] = "";
  const faded = readText(values, "fadeColor");
  if (faded) vars["--threaded-fade-color"] = faded;
  return { vars, attrs };
}
