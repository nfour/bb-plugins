import assert from "node:assert/strict";
import { test } from "node:test";
import { FADE_STOPS, fadeStopIndex, fadeStopLabel } from "./shared.ts";
import { activityTimes, createFadePaint, fadeOf, projectFadeKey, threadFadeKey } from "./fade.ts";

const DAY = 86_400_000;
const NOW = 100 * DAY;
const thread = (id: string, at: number, extra: Record<string, unknown> = {}) => ({
  id,
  projectId: "p",
  parentThreadId: null as string | null,
  status: "idle",
  isArchived: false,
  isHidden: false,
  createdAt: 1,
  latestAttentionAt: at,
  ...extra,
});

test("the fade runs from none to full over the duration", () => {
  assert.equal(fadeOf(NOW, NOW, 3 * DAY), 0);
  assert.equal(fadeOf(NOW - 3_600_000, NOW, 3 * DAY), 0.01);
  assert.equal(fadeOf(NOW - 1.5 * DAY, NOW, 3 * DAY), 0.5);
  assert.equal(fadeOf(NOW - 9 * DAY, NOW, 3 * DAY), 1);
  assert.equal(fadeOf(NOW + 1000, NOW, 3 * DAY), 0);
});

test("a working thread counts as active now", () => {
  const times = activityTimes([thread("a", NOW - 5 * DAY, { status: "active" })], NOW);
  assert.equal(times.get(threadFadeKey("a")), NOW);
  assert.equal(times.get(projectFadeKey("p")), NOW);
});

test("a thread counts its newer of update and attention", () => {
  const times = activityTimes([thread("a", NOW - 5 * DAY, { updatedAt: NOW - DAY }), thread("b", NOW - DAY, { updatedAt: NOW - 5 * DAY })], NOW);
  assert.equal(times.get(threadFadeKey("a")), NOW - DAY);
  assert.equal(times.get(threadFadeKey("b")), NOW - DAY);
});

test("a parent and its project take the newest activity under them", () => {
  const times = activityTimes([thread("root", NOW - 5 * DAY), thread("mid", NOW - 4 * DAY, { parentThreadId: "root" }), thread("leaf", NOW - DAY, { parentThreadId: "mid" }), thread("other", NOW - 6 * DAY)], NOW);
  assert.equal(times.get(threadFadeKey("root")), NOW - DAY);
  assert.equal(times.get(threadFadeKey("mid")), NOW - DAY);
  assert.equal(times.get(threadFadeKey("other")), NOW - 6 * DAY);
  assert.equal(times.get(projectFadeKey("p")), NOW - DAY);
});

test("archived and off-list threads count for nothing, and a parent loop ends", () => {
  const times = activityTimes([thread("a", NOW - 2 * DAY, { parentThreadId: "b" }), thread("b", NOW - 3 * DAY, { parentThreadId: "a" }), thread("gone", NOW, { isArchived: true, parentThreadId: "a" }), thread("off", NOW, { isHidden: true })], NOW);
  assert.equal(times.get(threadFadeKey("a")), NOW - 2 * DAY);
  assert.equal(times.get(threadFadeKey("b")), NOW - 2 * DAY);
  assert.equal(times.has(threadFadeKey("gone")), false);
  assert.equal(times.get(projectFadeKey("p")), NOW - 2 * DAY);
});

test("the paint writes only what changed and cleans up", () => {
  const paint = createFadePaint();
  const props = new Map<string, string>();
  const element = { style: { setProperty: (name: string, value: string) => void props.set(name, value), removeProperty: (name: string) => props.delete(name) } };
  const stop = paint.register("t:a", element);
  assert.equal(paint.update(new Map([["t:a", 0.25], ["t:b", 0.5]])), 1);
  assert.equal(props.get("--threaded-age"), "0.25");
  assert.equal(paint.update(new Map([["t:a", 0.25], ["t:b", 0.5]])), 0);
  assert.equal(paint.update(new Map([["t:b", 0.5]])), 1);
  assert.equal(props.has("--threaded-age"), false);
  paint.update(new Map([["t:a", 0.75]]));
  assert.equal(props.get("--threaded-age"), "0.75");
  stop();
  assert.equal(props.has("--threaded-age"), false);
  assert.equal(paint.update(new Map([["t:a", 0.9]])), 0);
});

test("the slider steps by the hour to a day, then by the day", () => {
  assert.equal(FADE_STOPS.length, 53);
  assert.deepEqual([FADE_STOPS[0], FADE_STOPS[23], FADE_STOPS[24], FADE_STOPS[52]], [1, 24, 48, 720]);
  assert.equal(fadeStopIndex(72), 25);
  assert.equal(fadeStopIndex(30), 23);
  assert.deepEqual([fadeStopLabel(5), fadeStopLabel(24), fadeStopLabel(72)], ["5h", "24h", "3d"]);
});
