import assert from "node:assert/strict";
import { test } from "node:test";
import { clampHeight, clampNumber, convertHeight, isColor, isFontName, lookFrom, lookVars, LOOK_DEFAULTS, snap } from "./look.ts";

test("lookFrom: nothing saved is the defaults, and carries no custom property", () => {
  const look = lookFrom(undefined);
  assert.deepEqual(look, { size: 14, alpha: 100, margin: -12, color: "", font: "", height: 144, heightUnit: "px" });
  assert.deepEqual(Object.values(lookVars(look)), [null, null, null, null, null]);
});

test("lookFrom: values out of range or of the wrong type fall back or clamp", () => {
  const look = lookFrom({ boxSize: 99, boxAlpha: "x", boxColor: "red", boxFont: "a;b", boxHeight: 9999, boxHeightUnit: "em" });
  assert.deepEqual(look, { size: 24, alpha: 100, margin: -12, color: "", font: "", height: 600, heightUnit: "px" });
  assert.equal(lookFrom({ boxHeight: 400, boxHeightUnit: "vh" }).height, 60);
  assert.equal(lookFrom({ boxMargin: 99 }).margin, 48);
  assert.equal(lookFrom({ boxMargin: -99 }).margin, -16);
  assert.equal(lookFrom({ boxHeightUnit: "vh" }).height, 20);
});

test("lookVars: only what differs from the defaults", () => {
  const vars = lookVars(lookFrom({ boxSize: 16, boxFont: " Fira Code ", boxColor: "#ff8800", boxAlpha: 60, boxHeight: 30, boxHeightUnit: "vh" }));
  assert.equal(vars["--open-thinking-size"], "16px");
  assert.equal(vars["--open-thinking-font"], '"Fira Code", ui-sans-serif, system-ui, sans-serif');
  assert.equal(vars["--open-thinking-text"], "color-mix(in srgb, #ff8800 60%, transparent)");
  assert.equal(vars["--open-thinking-height"], "30vh");
  assert.equal(lookVars(lookFrom({ boxAlpha: 40 }))["--open-thinking-text"], "color-mix(in srgb, var(--muted-foreground, currentColor) 40%, transparent)");
  assert.equal(lookVars(lookFrom({ boxHeight: LOOK_DEFAULTS.boxHeight }))["--open-thinking-height"], null);
});

test("isColor and isFontName: only what is safe to put in a stylesheet", () => {
  assert.ok(isColor("") && isColor("#a0B1c2"));
  assert.ok(!isColor("#fff") && !isColor("red") && !isColor("#12345g") && !isColor(5));
  assert.ok(isFontName("") && isFontName("Fira Code") && isFontName("JetBrains Mono-2"));
  assert.ok(!isFontName("a;b") && !isFontName('x"y') && !isFontName("x}y") && !isFontName("a".repeat(81)));
});

test("clampHeight and convertHeight: per unit, and between units for the window", () => {
  assert.equal(clampHeight(10, "px"), 60);
  assert.equal(clampHeight(100, "vh"), 60);
  assert.equal(convertHeight(144, "px", "vh", 800), 18);
  assert.equal(convertHeight(20, "vh", "px", 800), 156);
  assert.equal(convertHeight(300, "px", "px", 800), 300);
});

test("snap: held in range and moved to the nearest step from the minimum", () => {
  assert.equal(snap(7, 0, 10, 5), 5);
  assert.equal(snap(8, 0, 10, 5), 10);
  assert.equal(snap(-3, 0, 10, 5), 0);
  assert.equal(snap(99, 0, 10, 5), 10);
  assert.equal(clampNumber("boxAlpha", 63), 65);
  assert.equal(clampNumber("boxMargin", -11), -10);
  assert.equal(clampHeight(150, "px"), 156);
  assert.equal(clampHeight(21.4, "vh"), 21);
});

test("lookVars: the margin only when it is not the default", () => {
  assert.equal(lookVars(lookFrom({ boxMargin: 8 }))["--open-thinking-margin"], "8px");
  assert.equal(lookVars(lookFrom({ boxMargin: -12 }))["--open-thinking-margin"], null);
});
