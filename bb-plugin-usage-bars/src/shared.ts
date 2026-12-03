// What the page and the backend both read. No imports here: the page bundle must not pull in the backend's libraries.

type Common = { label: string; description?: string };
type SelectDef = Common & { type: "select"; options: string[]; experimental_optionLabels?: Record<string, string>; default: Layout };

/** Every setting, once. The backend defines them from this list and BB's settings page draws them. */
export const SETTINGS = {
  layout: {
    type: "select",
    label: "Bar direction",
    description: "Columns stand side by side and fill upward, like BB's chart icon. Rows are stacked and fill to the right.",
    options: ["columns", "rows"],
    experimental_optionLabels: { columns: "Columns", rows: "Rows" },
    default: "columns",
  },
} satisfies Record<string, SelectDef>;

export type Layout = "columns" | "rows";

/** The realtime channel on which the backend tells pages that usage may have moved (a thread finished a turn). */
export const STALE = "stale";

/** BB's built-in usage plugin, whose data and footer button these bars use. */
export const USAGE_PLUGIN = "bb--provider-usage";
/** BB's footer key for that plugin's button: `data-footer-item` on its list item. */
export const FOOTER_ITEM = `plugin:${USAGE_PLUGIN}/usage`;
/** Where the built-in card keeps the machine the reader picked in it (localStorage, this origin). */
export const MACHINE_CHOICE_KEY = `bb.${USAGE_PLUGIN}.selected-machine.v1`;

/** One usage window as the backend hands it over. */
export interface UsageWindow {
  label: string;
  usedPercent: number;
  /** ISO time, or null when the provider gave none. */
  resetsAt: string | null;
}

/** One provider account on a machine; `windows` is null unless its usage read is `ok`. */
export interface UsageProvider {
  providerId: string;
  displayName: string;
  windows: UsageWindow[] | null;
}

/** One machine (or a `source:` pseudo machine) as the built-in reports it. */
export interface UsageMachine {
  id: string;
  status: string;
  error: string | null;
  providers: UsageProvider[];
}
