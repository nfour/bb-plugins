import assert from "node:assert/strict";
import { test } from "node:test";
import { tooltipPlace, workingFacts, PIN_PUSH, pushedX, WORK_STEP, workStamp, tipPlace, agentName, aimsAtCard, ancestorsOf, cardLeft, cardTop, childEdge, childrenOf, refreshStamp, REFRESH_STEP, contextLabel, modelName, readDetails, shortCount, shortPath, contextShare, workingPath, clampPin, messageHref } from "./hoverInfo.ts";

test("the card touches the sidebar and stays on a narrow screen", () => {
  assert.equal(cardLeft(320, 440, 1400), 320);
  assert.equal(cardLeft(320, 440, 600), 160);
  assert.equal(cardLeft(320, 440, 300), 0);
});

test("the card lines up with its row and moves up only to fit", () => {
  assert.equal(cardTop(100, 300, 900), 100);
  assert.equal(cardTop(800, 300, 900), 592);
  assert.equal(cardTop(2, 300, 900), 8);
  assert.equal(cardTop(100, 1000, 900), 8);
});

test("a path keeps its last two folders", () => {
  assert.equal(shortPath("/home/user/Work/BBPlugins"), "…/Work/BBPlugins");
  assert.equal(shortPath("/tmp"), "/tmp");
  assert.equal(shortPath(null), null);
});

test("children are open ones, newest first, cut to the limit", () => {
  const threads = [
    { id: "a", parentThreadId: "p", updatedAt: 1 },
    { id: "b", parentThreadId: "p", updatedAt: 3 },
    { id: "c", parentThreadId: "p", updatedAt: 2 },
    { id: "d", parentThreadId: "p", updatedAt: 9, isArchived: true },
    { id: "e", parentThreadId: "x", updatedAt: 9 },
  ];
  assert.deepEqual(childrenOf(threads, "p").map((thread) => thread.id), ["b", "c", "a"]);
});

const family = (links: Record<string, string | null>) => {
  const all = new Map(Object.entries(links).map(([id, parentThreadId]) => [id, { id, parentThreadId }]));
  return (id: string) => all.get(id);
};

test("parents run outermost first, cut to the nearest ones", () => {
  const get = family({ a: null, b: "a", c: "b", d: "c", e: "d" });
  assert.deepEqual(ancestorsOf(get, get("c")!, 3).map((item) => item.id), ["a", "b"]);
  assert.deepEqual(ancestorsOf(get, get("e")!, 3).map((item) => item.id), ["b", "c", "d"]);
  assert.deepEqual(ancestorsOf(get, get("a")!, 3), []);
});

test("a parent loop or a missing parent ends the walk", () => {
  const loop = family({ a: "b", b: "a" });
  assert.deepEqual(ancestorsOf(loop, loop("a")!, 3).map((item) => item.id), ["b"]);
  const gap = family({ a: "gone" });
  assert.deepEqual(ancestorsOf(gap, gap("a")!, 3), []);
});

const card = { left: 320, top: 100, bottom: 400 };

test("a move heading for the card counts as aiming at it", () => {
  assert.equal(aimsAtCard({ x: 100, y: 200 }, { x: 150, y: 225 }, card), true);
});

test("straight up or down the list does not", () => {
  assert.equal(aimsAtCard({ x: 100, y: 200 }, { x: 100, y: 225 }, card), false);
  assert.equal(aimsAtCard({ x: 100, y: 200 }, { x: 99, y: 225 }, card), false);
});

test("a steep move that would miss the card does not", () => {
  assert.equal(aimsAtCard({ x: 100, y: 300 }, { x: 102, y: 340 }, card), false);
});

test("names read as people say them", () => {
  assert.equal(agentName("claude-code"), "Claude Code");
  assert.equal(modelName("claude-opus-5-5"), "Opus 5.5");
  assert.equal(modelName("claude-fable-5-2"), "Fable 5.2");
  assert.equal(modelName("claude-sonnet-4-20250514"), "Sonnet 4");
  assert.equal(modelName("gpt-5"), "gpt-5");
  assert.equal(modelName(null), null);
});

test("counts are short", () => {
  assert.equal(shortCount(950), "950");
  assert.equal(shortCount(160116), "160k");
  assert.equal(shortCount(14356250), "14.4M");
  assert.equal(shortCount(1000000), "1M");
});

test("context shows its share when the window is known", () => {
  assert.equal(contextLabel({ contextUsed: 160116, contextWindow: 1000000 }), "160k of 1M · 16%");
  assert.equal(contextLabel({ contextUsed: 500, contextWindow: null }), "500");
  assert.equal(contextLabel({ contextUsed: null, contextWindow: 10 }), null);
});

test("details come from the events, and missing data stays empty", () => {
  const details = readDetails(
    { execution: { model: "claude-opus-5-5", reasoningLevel: "medium", permissionMode: "auto" } },
    { tokenUsage: { total: { totalTokens: 42 } } },
    { contextWindowUsage: { usedTokens: 10, modelContextWindow: 100 } },
    7,
    false,
  );
  assert.deepEqual(details, { model: "claude-opus-5-5", effort: "medium", mode: "auto", turns: 7, turnsCapped: false, contextUsed: 10, contextWindow: 100, tokens: 42 });
  assert.deepEqual(readDetails(undefined, null, "x", 0, false), { model: null, effort: null, mode: null, turns: 0, turnsCapped: false, contextUsed: null, contextWindow: null, tokens: null });
});

test("context share is clamped and unknown without a window", () => {
  assert.equal(contextShare({ contextUsed: 50, contextWindow: 200 }), 0.25);
  assert.equal(contextShare({ contextUsed: 300, contextWindow: 200 }), 1);
  assert.equal(contextShare({ contextUsed: 50, contextWindow: null }), null);
  assert.equal(contextShare({ contextUsed: null, contextWindow: 200 }), null);
});

test("the working path runs from a working thread up through its parents", () => {
  const rows = [
    { id: "a", parentThreadId: null, on: false },
    { id: "b", parentThreadId: "a", on: true },
    { id: "c", parentThreadId: "b", on: false },
    { id: "d", parentThreadId: "a", on: false },
    { id: "x", parentThreadId: "y", on: true },
    { id: "y", parentThreadId: "x", on: false },
  ];
  assert.deepEqual([...workingPath(rows, (row) => row.on)].sort(), ["a", "b", "x", "y"]);
});

test("children come most recently updated first", () => {
  const kids = ["a", "b", "c"].map((id, index) => ({ id, parentThreadId: "p", isArchived: false, updatedAt: index }));
  assert.deepEqual(childrenOf(kids, "p").map((child) => child.id), ["c", "b", "a"]);
});

test("slow reads repeat once a step while working, and whenever a turn starts or ends", () => {
  assert.equal(refreshStamp(REFRESH_STEP + 1, true), refreshStamp(REFRESH_STEP + 9000, true));
  assert.notEqual(refreshStamp(REFRESH_STEP, true), refreshStamp(REFRESH_STEP * 2, true));
  assert.notEqual(refreshStamp(REFRESH_STEP, true), refreshStamp(REFRESH_STEP, false));
});

test("a kept card's title bar stays reachable", () => {
  assert.deepEqual(clampPin(100, 50, 460, 1400, 900), { x: 100, y: 50 });
  assert.deepEqual(clampPin(100, -30, 460, 1400, 900), { x: 100, y: 0 });
  assert.deepEqual(clampPin(5000, 5000, 460, 1400, 900), { x: 1360, y: 872 });
  assert.deepEqual(clampPin(-5000, 10, 460, 1400, 900), { x: -420, y: 10 });
});

test("a message link is BB's own address", () => {
  assert.equal(messageHref("proj_a", "thr_b", 42, false), "/projects/proj_a/threads/thr_b#msg=42");
  assert.equal(messageHref("proj_personal", "thr_b", 0, true), "/threads/thr_b#msg=0");
});

test("the full message opens on the side with room", () => {
  assert.equal(tipPlace({ left: 320, right: 780 }, 100, 540, 200, 1400, 900).side, "right");
  const left = tipPlace({ left: 900, right: 1360 }, 100, 540, 200, 1400, 900);
  assert.deepEqual([left.side, left.left, left.width], ["left", 356, 540]);
  const tight = tipPlace({ left: 300, right: 760 }, 100, 540, 200, 1000, 900);
  assert.deepEqual([tight.side, tight.width, tight.left], ["left", 288, 8]);
});

test("the full message stays inside the window", () => {
  assert.equal(tipPlace({ left: 320, right: 780 }, 800, 540, 300, 1400, 900).top, 592);
  assert.equal(tipPlace({ left: 320, right: 780 }, 100, 540, 2000, 1400, 900).top, 8);
  const small = tipPlace({ left: 0, right: 390 }, 10, 540, 100, 390, 800);
  assert.ok(small.left >= 8 && small.left + small.width <= 382);
});

test("a working thread's git is read once a minute, and again when the turn ends", () => {
  const start = WORK_STEP * 10;
  assert.equal(workStamp(start, true), workStamp(start + WORK_STEP - 1, true));
  assert.notEqual(workStamp(start, true), workStamp(start + WORK_STEP, true));
  assert.notEqual(workStamp(start + 5, true), workStamp(start + 5, false));
});

test("a floated card is pushed right as far as the window allows, never left", () => {
  assert.equal(pushedX(300, 460, 1400), 300 + PIN_PUSH);
  assert.equal(pushedX(930, 460, 1400), 932);
  assert.equal(pushedX(1000, 460, 1400), 1000);
});

test("a tooltip sits above its element with its arrow on the button", () => {
  const button = { left: 100, top: 200, width: 24, bottom: 222 };
  assert.deepEqual(tooltipPlace(button, 80, 24, 1400), { left: 72, top: 169, arrow: 40, side: "above" });
  assert.equal(tooltipPlace({ ...button, top: 10, bottom: 32 }, 80, 24, 1400).side, "below");
  const pushed = tooltipPlace({ ...button, left: 10 }, 80, 24, 1400);
  assert.equal(pushed.left, 6);
  assert.equal(pushed.arrow, 16);
});

test("working facts light the path up to the root and skip archived work for its project", () => {
  const row = (id: string, parentThreadId: string | null, projectId: string, isArchived = false) => ({ id, parentThreadId, projectId, isArchived });
  const facts = workingFacts([row("root", null, "a"), row("kid", "root", "a"), row("old", null, "b", true)], (thread) => thread.id === "kid" || thread.id === "old");
  assert.deepEqual([...facts.lit].sort(), ["kid", "old", "root"]);
  assert.deepEqual([...facts.projects], ["a"]);
});

test("a child card sits right of its card, or left when the right has no room", () => {
  assert.equal(childEdge({ left: 300, right: 760 }, 460, 1400), 766);
  assert.equal(childEdge({ left: 900, right: 1360 }, 460, 1400), 434);
  assert.equal(childEdge({ left: 100, right: 560 }, 460, 700), 0);
});
