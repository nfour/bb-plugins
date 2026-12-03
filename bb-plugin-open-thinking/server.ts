// bb-plugin-open-thinking — backend entry.
//
// Owns the settings. The work is done in the page by app.tsx; the page calls back here only to
// write a setting (the frontend can read plugin settings but not write them).
import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { HEIGHT_UNITS, LOOK_DEFAULTS, LOOK_TEXT, NUMBER_KEYS, NUMBER_RANGES, TEXT_KEYS, clampHeight, clampNumber, isText, isUnit } from "./src/look";
import { DEFAULTS, HELP, LABELS, SETTING_KEYS } from "./src/shared";

export const rpcContract = defineRpcContract({
  set_setting: { input: z.object({ key: z.enum(SETTING_KEYS), value: z.boolean() }), output: z.null() },
  set_number: { input: z.object({ key: z.enum(NUMBER_KEYS), value: z.number() }), output: z.null() },
  set_text: { input: z.object({ key: z.enum(TEXT_KEYS), value: z.string() }), output: z.null() },
  // The height and its unit are written together, so a reader never sees one with the other's range.
  set_height: { input: z.object({ value: z.number(), unit: z.enum(HEIGHT_UNITS as ["px", "vh"]) }), output: z.null() },
});

export default async function plugin(bb: BbPluginApi) {
  const settings = bb.settings.define({
    enabled: {
      type: "boolean",
      label: LABELS.enabled,
      description: HELP.enabled,
      default: DEFAULTS.enabled,
    },
    streamAnimation: {
      type: "boolean",
      label: LABELS.streamAnimation,
      description: HELP.streamAnimation,
      default: DEFAULTS.streamAnimation,
    },
    boxSize: {
      type: "number",
      label: `${LOOK_TEXT.boxSize.label} (px)`,
      description: `${LOOK_TEXT.boxSize.help} ${NUMBER_RANGES.boxSize.min} to ${NUMBER_RANGES.boxSize.max}.`,
      default: LOOK_DEFAULTS.boxSize,
    },
    boxFont: { type: "string", label: LOOK_TEXT.boxFont.label, description: LOOK_TEXT.boxFont.help, default: LOOK_DEFAULTS.boxFont },
    boxColor: { type: "string", label: LOOK_TEXT.boxColor.label, description: LOOK_TEXT.boxColor.help, default: LOOK_DEFAULTS.boxColor },
    boxAlpha: {
      type: "number",
      label: `${LOOK_TEXT.boxAlpha.label} (%)`,
      description: `${LOOK_TEXT.boxAlpha.help} ${NUMBER_RANGES.boxAlpha.min} to ${NUMBER_RANGES.boxAlpha.max}.`,
      default: LOOK_DEFAULTS.boxAlpha,
    },
    boxMargin: {
      type: "number",
      label: `${LOOK_TEXT.boxMargin.label} (px)`,
      description: `${LOOK_TEXT.boxMargin.help} ${NUMBER_RANGES.boxMargin.min} to ${NUMBER_RANGES.boxMargin.max}.`,
      default: LOOK_DEFAULTS.boxMargin,
    },
    boxHeight: { type: "number", label: LOOK_TEXT.boxHeight.label, description: LOOK_TEXT.boxHeight.help, default: LOOK_DEFAULTS.boxHeight },
    boxHeightUnit: {
      type: "select",
      label: LOOK_TEXT.boxHeightUnit.label,
      description: LOOK_TEXT.boxHeightUnit.help,
      default: LOOK_DEFAULTS.boxHeightUnit,
      options: [...HEIGHT_UNITS],
      experimental_optionLabels: { px: "Pixels (px)", vh: "Share of the window (vh)" },
    },
  });
  bb.rpc.register(rpcContract, {
    set_setting: async ({ key, value }) => {
      await settings.experimental_set({ [key]: value });
      return null;
    },
    set_number: async ({ key, value }) => {
      await settings.experimental_set({ [key]: clampNumber(key, value) });
      return null;
    },
    set_text: async ({ key, value }) => {
      if (!isText(key, value)) throw new Error(`Not a valid ${key}`);
      await settings.experimental_set({ [key]: value.trim() });
      return null;
    },
    set_height: async ({ value, unit }) => {
      if (!isUnit(unit)) throw new Error("Unknown unit");
      await settings.experimental_set({ boxHeight: clampHeight(value, unit), boxHeightUnit: unit });
      return null;
    },
  });
  bb.log.info("loaded");
  bb.onDispose(() => bb.log.info("disposed"));
}
