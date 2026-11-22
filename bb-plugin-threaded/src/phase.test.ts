import assert from "node:assert/strict";
import { test } from "node:test";
import { syncPhase, attachPhaseSync } from "./phase.ts";

test("every phase animation shares one clock and others are left alone", () => {
  const guide = { animationName: "threaded-phase-guide", startTime: 812 };
  const edge = { animationName: "threaded-phase-edge", startTime: 1440 };
  const spinner = { animationName: "spin", startTime: 77 };
  syncPhase({ getAnimations: () => [guide, edge, spinner] });
  assert.equal(guide.startTime, 0);
  assert.equal(edge.startTime, 0);
  assert.equal(spinner.startTime, 77);
});

test("an animation already on the clock is not written again", () => {
  let writes = 0;
  const steady = {
    animationName: "threaded-phase-guide",
    get startTime() {
      return 0;
    },
    set startTime(_value: number) {
      writes += 1;
    },
  };
  syncPhase({ getAnimations: () => [steady] });
  assert.equal(writes, 0);
});

test("no list yet is fine", () => {
  assert.doesNotThrow(() => syncPhase(null));
});

test("a phase that starts later joins the clock, and others are left alone", () => {
  const events = new EventTarget();
  const late = { animationName: "threaded-phase-icon", startTime: 900 as number | null };
  const other = { animationName: "spin", startTime: 900 as number | null };
  const element = { getAnimations: () => [late, other] };
  const detach = attachPhaseSync({
    addEventListener: (_type: string, listener: unknown) => events.addEventListener("go", (event) => {
      Object.assign(event, { animationName: (event as Event & { name?: string }).name });
      (listener as (event: unknown) => void)({ animationName: "threaded-phase-icon", target: element });
    }),
    removeEventListener: () => undefined,
  } as never);
  events.dispatchEvent(new Event("go"));
  assert.equal(late.startTime, 0);
  assert.equal(other.startTime, 900);
  detach();
});
