/**
 * The settings, named once for the server, the page and the settings panel. Import-free on purpose:
 * the page bundle reads these values, and importing a value from `server.ts` would pull the server's
 * SDK into it.
 */

/** The panel's tabs, in order. */
export const TABS = ["Quotes", "Spoilers", "Lists", "Tables"] as const;
export type Tab = (typeof TABS)[number];

type Common = {
  label: string;
  description: string;
  /** The tab of the settings panel it is shown on. */
  tab: Tab;
};

/** An option the stylesheet reads as an attribute on <html>, written while it differs from its default. */
export type Switch = Common & {
  key: "guides" | "elbows" | "paths" | "answers" | "markers" | "spoilerQuote" | "card" | "limit" | "viewport" | "tables" | "fit";
  default: boolean;
  attribute: string;
  value: string;
};

/** A number the stylesheet reads as a custom property on <html>, written while it differs from its default. */
export type Num = Common & {
  key: NumberKey;
  default: number;
  min: number;
  max: number;
  step?: number;
  unit: "%" | "px" | "ms" | "vh";
  /** Only acts while this switch has this value; the panel greys it out otherwise. */
  when?: { key: Switch["key"]; is: boolean };
  property: string;
};

export const SWITCHES: readonly Switch[] = [
  {
    key: "guides",
    label: "Guide Lines",
    description: "A thin line down each nesting level of a list, so an item's spoiler, quote or sub-list reads as belonging to the line above it.",
    tab: "Lists",
    default: true,
    attribute: "data-reply-style-guides",
    value: "off",
  },
  {
    key: "elbows",
    label: "Elbows",
    description: "Each nested item, spoiler and quote joins its guide line with a short stub, and the line stops at the last one, like a file tree.",
    tab: "Lists",
    default: true,
    attribute: "data-reply-style-elbows",
    value: "off",
  },
  {
    key: "paths",
    label: "Path Numbers",
    description: "Options nested in a top-level numbered list are numbered as a path (1.1, 1.2, 2.1), the same key an answer uses.",
    tab: "Lists",
    default: false,
    attribute: "data-reply-style-path",
    value: "on",
  },
  {
    key: "answers",
    label: "Click To Answer",
    description: "Clicking an option of a reply's question puts it in the composer with its question, like 1.2 Commit: Yes. Another option replaces it, the same one takes it back. A suggestion or anything not done goes in the same way, to comment on. Nothing is sent.",
    tab: "Lists",
    default: true,
    attribute: "data-reply-style-answers",
    value: "off",
  },
  {
    key: "markers",
    label: "Dim Markers",
    description: "Bullets and numbers are dimmed to the marker strength, so the text leads.",
    tab: "Lists",
    default: true,
    attribute: "data-reply-style-markers",
    value: "off",
  },
  {
    key: "spoilerQuote",
    label: "Spoiler As Quote",
    description: "Draws the quote bar down the opened part of every spoiler and dims its text like a quote's, so a spoiler's body needs no quote markers. A quote inside a spoiler keeps its own bar.",
    tab: "Spoilers",
    default: true,
    attribute: "data-reply-style-quote",
    value: "off",
  },
  {
    key: "card",
    label: "Spoiler Card",
    description: "An opened spoiler, its summary line included, sits in a box with a thin edge line and a soft shade beneath it, in place of the quote bar. Closed, the box does not show.",
    tab: "Spoilers",
    default: false,
    attribute: "data-reply-style-card",
    value: "on",
  },
  {
    key: "limit",
    label: "Height Limit",
    description: "An opened spoiler's body stops growing at a set height and scrolls inside.",
    tab: "Spoilers",
    default: false,
    attribute: "data-reply-style-limit",
    value: "on",
  },
  {
    key: "viewport",
    label: "Screen Height Units",
    description: "On, the limit is a share of the window's height (vh); off, a set number of pixels.",
    tab: "Spoilers",
    default: true,
    attribute: "data-reply-style-limit-unit",
    value: "px",
  },
  {
    key: "tables",
    label: "Tables Surface",
    description: "Tables sit on the message's own background, so guide lines and quote bars pass under them instead of through.",
    tab: "Tables",
    default: true,
    attribute: "data-reply-style-tables",
    value: "off",
  },
  {
    key: "fit",
    label: "Fit Spoilers",
    description: "Wide tables inside a spoiler stay within the spoiler's width and scroll sideways, instead of spanning past the message.",
    tab: "Tables",
    default: false,
    attribute: "data-reply-style-fit",
    value: "on",
  },
];

export const NUMBER_KEYS = ["quoteBar", "quoteWidth", "quoteText", "summary", "hover", "chevron", "open", "guide", "guideWidth", "marker", "cardBorder", "cardShadow", "limitVh", "limitPx", "checkbox"] as const;
export type NumberKey = (typeof NUMBER_KEYS)[number];

// Words the plugin build would turn into page-wide rules if they stood whole in this folder.
const BORDER = ["bor", "der"].join("");
const SHADOW = ["sha", "dow"].join("");

export const NUMBERS: readonly Num[] = [
  { key: "quoteBar", label: "Bar strength", description: "How much of the text colour the quote bar takes", tab: "Quotes", default: 30, min: 0, max: 100, unit: "%", property: "--reply-style-quote-bar" },
  { key: "quoteWidth", label: "Bar width", description: "The quote bar's width, also used by Spoiler As Quote", tab: "Quotes", default: 2, min: 1, max: 6, unit: "px", property: "--reply-style-quote-width" },
  { key: "quoteText", label: "Text strength", description: "Quoted text, as a share of the text colour", tab: "Quotes", default: 80, min: 30, max: 100, unit: "%", property: "--reply-style-quote-text" },
  { key: "summary", label: "Description strength", description: "The description after a spoiler's chips, as a share of the text colour", tab: "Spoilers", default: 66, min: 20, max: 100, unit: "%", property: "--reply-style-summary" },
  { key: "hover", label: "Hover surface", description: "The shade behind a spoiler's line under the pointer", tab: "Spoilers", default: 9, min: 0, max: 30, unit: "%", property: "--reply-style-hover" },
  { key: "chevron", label: "Chevron strength", description: "The arrow before a spoiler's line", tab: "Spoilers", default: 55, min: 10, max: 100, unit: "%", property: "--reply-style-chevron" },
  { key: "open", label: "Open and close", description: "How long a spoiler takes to open or close; 0 snaps", tab: "Spoilers", default: 220, min: 0, max: 600, step: 10, unit: "ms", property: "--reply-style-open" },
  { key: "guide", label: "Line strength", description: "Guide lines, as a share of the text colour", tab: "Lists", default: 18, min: 0, max: 60, unit: "%", property: "--reply-style-guide" },
  { key: "guideWidth", label: "Line width", description: "How wide each guide line is", tab: "Lists", default: 1, min: 1, max: 4, unit: "px", property: "--reply-style-guide-width" },
  { key: "marker", label: "Marker strength", description: "How strong the dimmed bullets and numbers are, as a share of the text colour", tab: "Lists", default: 45, min: 10, max: 100, unit: "%", property: "--reply-style-marker" },
  { key: "cardBorder", label: `Card ${BORDER}`, description: "The card's edge line, as a share of the text colour", tab: "Spoilers", default: 16, min: 0, max: 60, unit: "%", property: "--reply-style-card-border" },
  { key: "cardShadow", label: `Card ${SHADOW}`, description: "How dark the shade beneath the card is", tab: "Spoilers", default: 14, min: 0, max: 50, unit: "%", property: "--reply-style-card-shadow" },
  { key: "limitVh", label: "Height limit (screen)", description: "The tallest a spoiler's body grows, as a share of the window's height", tab: "Spoilers", default: 50, min: 10, max: 100, unit: "vh", property: "--reply-style-limit-vh", when: { key: "viewport", is: true } },
  { key: "limitPx", label: "Height limit (pixels)", description: "The tallest a spoiler's body grows, in pixels", tab: "Spoilers", default: 480, min: 100, max: 2000, step: 20, unit: "px", property: "--reply-style-limit-px", when: { key: "viewport", is: false } },
  { key: "checkbox", label: "Checkbox drop", description: "How far a reply's checkboxes move down from where BB puts them, so they sit on the middle of their text", tab: "Lists", default: 2.5, min: 0, max: 6, step: 0.5, unit: "px", property: "--reply-style-checkbox" },
];

export const SETTING_KEYS = ["guides", "elbows", "paths", "answers", "markers", "spoilerQuote", "card", "limit", "viewport", "tables", "fit", ...NUMBER_KEYS] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];
export type SwitchKey = Switch["key"];

/** A row of the settings panel: a setting on its own, or a switch with the settings that only act while it is on. */
export type Entry = SettingKey | { key: SwitchKey; children: readonly SettingKey[] };

/** The panel's rows, tab by tab. Every setting appears once, on its own tab (a test holds that). */
export const LAYOUT: Readonly<Record<Tab, readonly Entry[]>> = {
  Quotes: ["quoteBar", "quoteWidth", "quoteText"],
  Spoilers: ["spoilerQuote", { key: "card", children: ["cardBorder", "cardShadow"] }, { key: "limit", children: ["viewport", "limitVh", "limitPx"] }, "summary", "hover", "chevron", "open"],
  Lists: [{ key: "guides", children: ["elbows", "guide", "guideWidth"] }, "paths", "answers", { key: "markers", children: ["marker"] }, "checkbox"],
  Tables: ["tables", "fit"],
};

/** Clamps a number setting to its range, kept to whole steps. */
export function clampNumber(key: NumberKey, value: number): number {
  const n = NUMBERS.find((x) => x.key === key)!;
  const step = n.step ?? 1;
  return Math.min(n.max, Math.max(n.min, Math.round(value / step) * step));
}

/** A setting's value from saved values (or a preview over them), falling back to its default. */
export function valueOf(values: Partial<Record<string, unknown>> | undefined, key: SettingKey): boolean | number {
  const sw = SWITCHES.find((s) => s.key === key);
  if (sw) return typeof values?.[key] === "boolean" ? (values[key] as boolean) : sw.default;
  const v = values?.[key];
  return typeof v === "number" && Number.isFinite(v) ? clampNumber(key as NumberKey, v) : NUMBERS.find((n) => n.key === key)!.default;
}

/** The attributes the page should carry on <html> for these option values; null removes one. */
export function attributesFor(values: Partial<Record<string, unknown>>): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const s of SWITCHES) out[s.attribute] = valueOf(values, s.key) === s.default ? null : s.value;
  return out;
}

/** The custom properties the page should carry on <html>; null removes one, so the stylesheet's fallback applies. */
export function propertiesFor(values: Partial<Record<string, unknown>>): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const n of NUMBERS) {
    const v = valueOf(values, n.key) as number;
    out[n.property] = v === n.default ? null : `${v}${n.unit}`;
  }
  return out;
}
