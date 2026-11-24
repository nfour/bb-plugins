import assert from "node:assert/strict";
import { test } from "node:test";
import { phaseLook } from "./phaseLook.ts";

test("the defaults write nothing, so the stylesheet's own values hold", () => {
  assert.deepEqual(phaseLook({}), { vars: {}, attrs: {} });
});

test("speed scales the cycle and keeps stepped frames near the same rate", () => {
  const fast = phaseLook({ phaseSpeed: 200, phaseStyle: "stepped" }).vars;
  assert.equal(fast["--threaded-phase-duration"], "1.2s");
  assert.equal(fast["--threaded-phase-timing"], "steps(9)");
  const slow = phaseLook({ phaseSpeed: 50, phaseStyle: "stepped" }).vars;
  assert.equal(slow["--threaded-phase-duration"], "4.8s");
  assert.equal(slow["--threaded-phase-timing"], "steps(36)");
});

test("smooth is the stylesheet's own timing, and stepped is written even at the default speed", () => {
  assert.equal(phaseLook({ phaseStyle: "smooth", phaseSpeed: 200 }).vars["--threaded-phase-timing"], undefined);
  assert.equal(phaseLook({ phaseStyle: "stepped" }).vars["--threaded-phase-timing"], "steps(18)");
});

test("strength sets how far the colour and icons fall", () => {
  const strong = phaseLook({ phaseStrength: 100 }).vars;
  assert.equal(strong["--threaded-phase-low"], "0%");
  assert.equal(strong["--threaded-phase-icon-low"], "0.08");
  assert.equal(phaseLook({ phaseStrength: 0 }).vars["--threaded-phase-icon-low"], "1");
});

test("a variant swaps every keyframe for its own, and Wave marks the page", () => {
  const beat = phaseLook({ phaseVariant: "beat" }).vars;
  assert.equal(beat["--threaded-phase-guide"], "threaded-phase-guide-beat");
  assert.equal(beat["--threaded-phase-icon"], "threaded-phase-icon-beat");
  const wave = phaseLook({ phaseVariant: "wave", phaseGlow: true });
  assert.ok("data-threaded-phase-wave" in wave.attrs && "data-threaded-phase-glow" in wave.attrs);
});

test("glow strength and fade out are written only off their defaults", () => {
  assert.equal(phaseLook({ phaseGlowSize: 25 }).vars["--threaded-phase-glow-size"], undefined);
  assert.equal(phaseLook({ phaseGlowSize: 100 }).vars["--threaded-phase-glow-size"], "6px");
  assert.equal(phaseLook({ phaseFade: 0 }).vars["--threaded-phase-fade"], "0ms");
});
