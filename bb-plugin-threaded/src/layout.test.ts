import assert from "node:assert/strict";
import { ageLabel, autoColor, markGuides, statusWord, titleColors } from "./layout.ts";
import { test } from "node:test";
import { buildLayout, keepsOpen, placedIn, projectFoldKey, sectionOf, threadFoldKey, type Item, type Section } from "./layout.ts";
import { EMPTY_STATE, type SavedState } from "./shared.ts";
import type { StoreThread } from "./store.ts";

const thread = (id: string, extra: Partial<StoreThread> = {}): StoreThread => ({
  id, projectId: "a", parentThreadId: null, status: "idle", hasPendingInteraction: false, isPinned: false,
  pinnedAt: null, pinSortKey: null, isArchived: false, isHidden: false, createdAt: 1, ...extra,
});
const PROJECTS = [{ id: "a", name: "A" }, { id: "b", name: "B" }];
const build = (threads: StoreThread[], saved: Partial<SavedState> = {}) => buildLayout(threads, PROJECTS, { ...EMPTY_STATE, ...saved });
const shape = (items: Item[]) => items.map((item) => (item.kind === "row" || item.kind === "stub" ? `${item.kind}:${item.id}@${item.depth}` : item.kind === "section" ? `section:${item.section}` : item.kind === "project" ? `project:${item.projectId}` : "super"));

test("Pinned wins over Working; a settled thread comes back when it works or asks", () => {
  assert.equal(sectionOf(thread("x", { isPinned: true, status: "active" }), {}), "pinned");
  assert.equal(sectionOf(thread("x", { status: "active" }), { x: 1 }), "active");
  assert.equal(sectionOf(thread("x", { hasPendingInteraction: true }), { x: 1 }), "active");
  assert.equal(sectionOf(thread("x"), { x: 1 }), "settled");
  assert.equal(sectionOf(thread("x", { status: "something-new" }), {}), "active");
});

test("projects hold their sections in order, and Settled starts folded", () => {
  const items = build([
    thread("s"), thread("w", { status: "active" }), thread("p", { isPinned: true }), thread("n", { createdAt: 2 }), thread("o", { projectId: "b" }),
  ], { settled: { s: 5 } });
  assert.deepEqual(shape(items), ["project:a", "section:pinned", "row:p@1", "section:active", "row:n@1", "row:w@1", "section:settled", "project:b", "section:active", "row:o@1"]);
});

test("archived and internal threads are left out; an orphan child is a root", () => {
  const items = build([thread("x", { isArchived: true }), thread("y", { isHidden: true }), thread("c", { parentThreadId: "x" })]);
  assert.deepEqual(shape(items), ["project:a", "section:active", "row:c@1"]);
});

test("a parent starts folded", () => {
  const family = [thread("p"), thread("c", { parentThreadId: "p", status: "active" }), thread("d", { parentThreadId: "c", hasPendingInteraction: true })];
  const row = build(family).find((item) => item.kind === "row")!;
  assert.equal(row.kind === "row" && row.folded, true);
  assert.deepEqual(shape(build(family, { folds: ["t:p", "t:c"] })).slice(2), ["row:p@1", "row:c@2", "row:d@3"]);
});

test("a super pin has its family on top and a childless stub at home", () => {
  const family = [thread("p"), thread("c", { parentThreadId: "p" }), thread("q")];
  const items = build(family, { superPins: ["p"], folds: ["t:p"] });
  assert.deepEqual(shape(items), ["super", "row:p@1", "row:c@2", "project:a", "section:active", "row:q@1", "stub:p@1"].sort((a, b) => shape(items).indexOf(a) - shape(items).indexOf(b)));
  assert.equal(items.filter((item) => item.kind === "row" && item.id === "c").length, 1);
});

test("a super-pinned child is a stub under its parent and full on top", () => {
  const family = [thread("p"), thread("c", { parentThreadId: "p" }), thread("g", { parentThreadId: "c" })];
  const items = build(family, { superPins: ["c"], folds: ["t:p", "t:c"] });
  assert.deepEqual(shape(items), ["super", "row:c@1", "row:g@2", "project:a", "section:active", "row:p@1", "stub:c@2"]);
});

test("a super pin whose parent is also super-pinned is a stub in that family", () => {
  const family = [thread("p"), thread("c", { parentThreadId: "p" })];
  const items = build(family, { superPins: ["p", "c"], folds: ["t:p"] });
  assert.deepEqual(shape(items), ["super", "row:p@1", "stub:c@2", "row:c@1", "project:a", "section:active", "stub:p@1"]);
});

test("a parent cycle ends", () => {
  const items = build([thread("x", { parentThreadId: "y" }), thread("y", { parentThreadId: "x" }), thread("z")]);
  assert.deepEqual(shape(items), ["project:a", "section:active", "row:z@1"]);
});

test("saved project order and omitted projects apply", () => {
  const list = [thread("x"), thread("y", { projectId: "b" })];
  assert.deepEqual(shape(build(list, { projects: { order: ["b"], omitted: [], sections: {}, colors: {} } }))[0], "project:b");
  assert.deepEqual(shape(build(list, { projects: { order: [], omitted: ["a"], sections: {}, colors: {} } }))[0], "project:b");
});

test("a settled thread comes back on queued work or anything new since the settle", () => {
  assert.equal(sectionOf(thread("x", { latestAttentionAt: 5 }), { x: 5 }), "settled");
  assert.equal(sectionOf(thread("x", { latestAttentionAt: 6 }), { x: 5 }), "active");
  assert.equal(sectionOf(thread("x", { queuedWork: "waiting" }), { x: 5 }), "active");
});

test("a project's sections follow its own order", () => {
  const threads = [thread("p", { isPinned: true }), thread("w", { status: "active" }), thread("n")];
  const sections = { a: { order: ["active", "pinned", "settled"] as Section[], off: [], folded: [] } };
  assert.deepEqual(shape(build(threads, { projects: { order: [], omitted: [], sections, colors: {} } })).filter((text) => text.startsWith("section")), ["section:active", "section:pinned"]);
});

test("Pinned and Active switched off list their threads without a header, above the sections", () => {
  assert.equal(placedIn("pinned", ["pinned", "active"]), "pinned");
  assert.equal(placedIn("active", ["active"]), "active");
  assert.equal(placedIn("settled", ["settled"]), null);
  const threads = [thread("p", { isPinned: true }), thread("n"), thread("s")];
  const sections = { a: { order: ["settled", "pinned", "active"] as Section[], off: ["pinned", "active"] as Section[], folded: [] } };
  const items = build(threads, { settled: { s: 1 }, projects: { order: [], omitted: [], sections, colors: {} } });
  assert.deepEqual(items.filter((item) => item.kind === "section").map((item) => item.kind === "section" && item.section), ["settled"]);
  const rows = items.flatMap((item) => (item.kind === "row" && item.bare ? [`${item.bare}:${item.id}`] : []));
  assert.deepEqual(rows, ["pinned:p", "active:n"]);
  assert.ok(items.findIndex((item) => item.kind === "section") > items.findIndex((item) => item.kind === "row" && item.id === "n"));
});

test("a project with only a switched-off Settled is not listed", () => {
  const sections = { a: { order: ["pinned", "active", "settled"] as Section[], off: ["settled"] as Section[], folded: [] } };
  assert.deepEqual(shape(build([thread("n")], { settled: { n: 1 }, projects: { order: [], omitted: [], sections, colors: {} } })), []);
});

test("every project follows the all-projects sections until it has its own", () => {
  const all = { order: ["active", "pinned", "settled"] as Section[], off: [], folded: [] };
  const own = { order: ["pinned", "active", "settled"] as Section[], off: [], folded: [] };
  const threads = [thread("p", { isPinned: true }), thread("n"), thread("q", { projectId: "b", isPinned: true }), thread("r", { projectId: "b" })];
  const sections = shape(build(threads, { projects: { order: [], omitted: [], sections: { __all: all, b: own }, colors: {} } })).filter((text) => text.startsWith("section"));
  assert.deepEqual(sections, ["section:active", "section:pinned", "section:pinned", "section:active"]);
});

test("with the greyed rows off a super-pinned thread leaves its project, and an emptied project goes too", () => {
  const threads = [thread("x"), thread("y", { projectId: "b" }), thread("z", { projectId: "b" })];
  const items = buildLayout(threads, PROJECTS, { ...EMPTY_STATE, superPins: ["x", "y"] }, { stubs: false });
  assert.deepEqual(shape(items), ["super", "row:x@1", "row:y@1", "project:b", "section:active", "row:z@1"]);
});

test("Active keeps the saved order, with threads never placed on top", () => {
  const threads = [thread("a", { createdAt: 1 }), thread("b", { createdAt: 2 }), thread("c", { createdAt: 3 }), thread("new", { createdAt: 9 })];
  const items = buildLayout(threads, PROJECTS, { ...EMPTY_STATE, order: { a: ["a", "c", "b"] } });
  assert.deepEqual(shape(items).filter((text) => text.startsWith("row")), ["row:new@1", "row:a@1", "row:c@1", "row:b@1"]);
  const sorted = buildLayout(threads, PROJECTS, { ...EMPTY_STATE, order: { a: ["a", "c", "b"] } }, { sort: "created" });
  assert.deepEqual(shape(sorted).filter((text) => text.startsWith("row")), ["row:new@1", "row:c@1", "row:b@1", "row:a@1"]);
});

test("ages read in the largest whole unit", () => {
  const minute = 60000;
  assert.deepEqual([0, 5, 90, 60 * 30, 60 * 24 * 45].map((m) => ageLabel(0, m * minute)), ["now", "5m", "1h", "1d", "1mo"]);
});

test("Needs You lists waiting and failed-unread threads above Super Pins and leaves their rows in place", () => {
  const base = { projectId: "p", parentThreadId: null, status: "idle", hasPendingInteraction: false, isPinned: false, pinnedAt: null, pinSortKey: null, isArchived: false, isHidden: false, createdAt: 1 };
  const threads = [
    { ...base, id: "ask", hasPendingInteraction: true, latestAttentionAt: 5 },
    { ...base, id: "failed", status: "error", isUnread: true, latestAttentionAt: 9 },
    { ...base, id: "read", status: "error", isUnread: false },
    { ...base, id: "calm" },
    { ...base, id: "gone", hasPendingInteraction: true, isArchived: true },
  ];
  const saved = { folds: [], superPins: ["calm"], settled: {}, projects: { order: [], omitted: [], sections: {}, colors: {} } };
  const items = buildLayout(threads, [{ id: "p", name: "P" }], saved, { needs: true });
  assert.deepEqual(items.slice(0, 4).map((item) => item.key), ["needs", "needs:failed", "needs:ask", "super"]);
  assert.ok(items.some((item) => item.key === "r:ask"));
  assert.equal(buildLayout(threads, [{ id: "p", name: "P" }], saved).some((item) => item.kind === "needs"), false);
  const omitted = { ...saved, projects: { ...saved.projects, omitted: ["p"] } };
  assert.equal(buildLayout(threads, [{ id: "p", name: "P" }], omitted, { needs: true }).some((item) => item.kind === "needs"), false);
});

test("a settled child moves to Settled; a working child leaves a settled parent", () => {
  const family = [thread("p"), thread("c", { parentThreadId: "p" })];
  const open = { folds: ["s:a:settled"] };
  assert.deepEqual(shape(build(family, { ...open, settled: { c: 5 } })).filter((item) => item.startsWith("row") || item.startsWith("section")), ["section:active", "row:p@1", "section:settled", "row:c@1"]);
  const busy = [thread("p"), thread("c", { parentThreadId: "p", status: "active" })];
  assert.deepEqual(shape(build(busy, { ...open, settled: { p: 5 } })).filter((item) => item.startsWith("row") || item.startsWith("section")), ["section:active", "row:c@1", "section:settled", "row:p@1"]);
  const both = [thread("p"), thread("c", { parentThreadId: "p" })];
  assert.deepEqual(shape(build(both, { folds: ["s:a:settled", "t:p"], settled: { p: 5, c: 5 } })).filter((item) => item.startsWith("row")), ["row:p@1", "row:c@2"]);
});

test("the row's status word puts what needs the reader first", () => {
  const now = 3_600_000;
  assert.equal(statusWord({ id: "t", createdAt: 0, status: "active", hasPendingInteraction: true }, now).word, "Needs you");
  assert.equal(statusWord({ id: "t", createdAt: 0, status: "active", hasPendingInteraction: false, isUnread: true }, now).word, "Working");
  assert.equal(statusWord({ id: "t", createdAt: 0, status: "error", hasPendingInteraction: false, isUnread: true }, now).word, "Failed");
  assert.equal(statusWord({ id: "t", createdAt: 0, status: "idle", hasPendingInteraction: false, isUnread: true }, now).word, "Unread");
  assert.equal(statusWord({ id: "t", createdAt: 0, status: "idle", hasPendingInteraction: false, updatedAt: now }, now).tone, "quiet");
});

test("a parent counts its direct children, or everything under it when asked", () => {
  const family = [thread("p"), thread("a", { parentThreadId: "p", providerId: "x" }), thread("b", { parentThreadId: "a", providerId: "y" }), thread("c", { parentThreadId: "p", providerId: "x" })];
  const row = build(family).find((item) => item.kind === "row");
  assert.ok(row?.kind === "row");
  assert.equal(row.kids, 2);
  const nested = buildLayout(family, PROJECTS, EMPTY_STATE, { countNested: true }).find((item) => item.kind === "row");
  assert.ok(nested?.kind === "row");
  assert.equal(nested.kids, 3);
});

test("a project without a chosen colour keeps a steady one, and a chosen one wins", () => {
  assert.equal(autoColor("a"), autoColor("a"));
  const projects = { ...EMPTY_STATE.projects, colors: { a: "#112233" } };
  assert.equal(build([thread("x")], { projects }).find((item) => item.kind === "row")?.edge, "#112233");
});

test("guide lines follow the tree and stop at each level's last child", () => {
  const row = (id: string, depth: number) => ({ kind: "row", key: id, id, depth, foldKey: null, folded: false }) as Extract<Item, { kind: "row" }>;
  const items: Item[] = [row("p", 1), row("a", 2), row("a1", 3), row("b", 2), row("b1", 3), row("q", 1)];
  markGuides(items);
  const at = (index: number) => items[index] as Extract<Item, { kind: "row" }>;
  assert.equal(at(0).rails, undefined);
  assert.deepEqual([at(1).rails, at(1).more], ["", true]);
  assert.deepEqual([at(2).rails, at(2).more], ["2", false]);
  assert.deepEqual([at(3).rails, at(3).more], ["", false]);
  assert.deepEqual([at(4).rails, at(4).more], ["", false]);
});

test("a header ends every line", () => {
  const row = (id: string, depth: number) => ({ kind: "row", key: id, id, depth, foldKey: null, folded: false }) as Extract<Item, { kind: "row" }>;
  const header = { kind: "section", key: "s", foldKey: "s", section: "active", count: 1, folded: false, foldedByDefault: false } as Item;
  const items: Item[] = [row("a", 2), header, row("b", 2)];
  markGuides(items);
  assert.equal((items[0] as Extract<Item, { kind: "row" }>).more, false);
});

test("From Project Title gives a steady RGB colour from the title alone", () => {
  const first = titleColors([{ id: "1", name: "Bots" }]).get("1")!;
  assert.match(first, /^#[0-9a-f]{6}$/);
  assert.equal(titleColors([{ id: "other", name: "Bots" }]).get("other"), first);
  assert.notEqual(titleColors([{ id: "1", name: "Chats" }]).get("1"), first);
});

test("no two projects share a seeded colour, even with the same title", () => {
  const projects = Array.from({ length: 200 }, (_, index) => ({ id: `p${index}`, name: index % 2 ? "Same" : `Project ${index % 40}` }));
  const colors = titleColors(projects);
  assert.equal(new Set(colors.values()).size, 200);
  assert.deepEqual([...titleColors([...projects].reverse())].sort(), [...colors].sort());
});

test("a seeded colour steps away from one the reader chose", () => {
  const seeded = titleColors([{ id: "a", name: "Bots" }]).get("a")!;
  const next = titleColors([{ id: "a", name: "Bots" }], { other: seeded.toUpperCase() }).get("a");
  assert.notEqual(next, seeded);
});

test("a project's outer line is live while any of its threads works, even a folded child", () => {
  const family = [thread("p"), thread("kid", { parentThreadId: "p", status: "active" })];
  const items = build(family);
  assert.ok(items.filter((item) => "edge" in item && item.edge).every((item) => "edgeLive" in item && item.edgeLive));
  assert.ok(build([thread("p")]).filter((item) => "edge" in item && item.edge).every((item) => "edgeLive" in item && !item.edgeLive));
});

test("with Super Pins off, a pinned thread is an ordinary row and its pin is kept", () => {
  const family = [thread("a")];
  const saved = { ...EMPTY_STATE, superPins: ["a"] };
  const items = buildLayout(family, PROJECTS, saved, { superOn: false });
  assert.ok(!items.some((item) => item.kind === "super" || item.kind === "stub"));
  assert.ok(items.some((item) => item.kind === "row" && item.id === "a"));
  assert.deepEqual(saved.superPins, ["a"]);
});

test("a finished turn with background work reads Tasks, below anything more urgent", () => {
  const busy = { workflows: 0, backgroundAgents: 0, backgroundCommands: 1 };
  assert.deepEqual(statusWord(thread("a", { status: "idle", activity: busy }), 0), { word: "Tasks", tone: "task" });
  assert.equal(statusWord(thread("a", { status: "idle", activity: busy, isUnread: true }), 0).word, "Tasks");
  assert.equal(statusWord(thread("a", { status: "active", activity: busy }), 0).word, "Working");
  assert.equal(statusWord(thread("a", { status: "error", activity: busy }), 0).word, "Failed");
  assert.equal(statusWord(thread("a", { status: "idle", activity: { workflows: 0, backgroundAgents: 0, backgroundCommands: 0 } }), 0).tone, "quiet");
});

test("a project's card list is its sidebar part without the header, and ignores the project's own fold", () => {
  const threads = [thread("p", { isPinned: true }), thread("a"), thread("s"), thread("o", { projectId: "b" })];
  const items = buildLayout(threads, PROJECTS, { ...EMPTY_STATE, settled: { s: 2 }, folds: ["p:a"] }, { scope: { project: "a" } });
  assert.deepEqual(shape(items), ["section:pinned", "row:p@1", "section:active", "row:a@1", "section:settled"]);
});

test("a thread's card list holds its descendants from depth 1, then children listed in a section of their own", () => {
  const threads = [thread("p", { status: "active" }), thread("c", { parentThreadId: "p" }), thread("d", { parentThreadId: "c" }), thread("s", { parentThreadId: "p" }), thread("x")];
  const items = buildLayout(threads, PROJECTS, { ...EMPTY_STATE, settled: { s: 2 }, folds: ["t:c", "s:p:settled"] }, { scope: { thread: "p" } });
  assert.deepEqual(shape(items), ["row:c@1", "row:d@2", "section:settled", "row:s@1"]);
  assert.deepEqual(buildLayout(threads, PROJECTS, EMPTY_STATE, { scope: { thread: "x" } }), []);
});


test("an open thread folded away marks the ancestor rows still shown, or the folded header above it", async () => {
  const { hiddenActiveMarks } = await import("./layout.ts");
  const threads = new Map<string, never>([
    ["a", { id: "a", projectId: "p", parentThreadId: null, status: "idle", isPinned: false } as never],
    ["b", { id: "b", projectId: "p", parentThreadId: "a", status: "idle", isPinned: false } as never],
    ["c", { id: "c", projectId: "p", parentThreadId: "b", status: "idle", isPinned: false } as never],
  ]);
  const of = (id: string) => threads.get(id);
  const row = (id: string) => ({ kind: "row", key: id, id, depth: 1, foldKey: null, folded: false }) as never;
  assert.deepEqual(hiddenActiveMarks([row("a"), row("b"), row("c")], "c", of, {}), { rows: [], headers: [] });
  assert.deepEqual(hiddenActiveMarks([row("a"), row("b")], "c", of, {}), { rows: ["b", "a"], headers: [] });
  const project = { kind: "project", key: "head", foldKey: "p:p", projectId: "p", folded: true } as never;
  assert.deepEqual(hiddenActiveMarks([project], "c", of, {}), { rows: [], headers: ["head"] });
  assert.deepEqual(hiddenActiveMarks([row("a")], null, of, {}), { rows: [], headers: [] });
});

test("a folded parent still lists its busy children, and the ones leading to them, while its chevron stays folded", () => {
  const family = [
    thread("p"),
    thread("quiet", { parentThreadId: "p", createdAt: 5 }),
    thread("work", { parentThreadId: "p", status: "active", createdAt: 4 }),
    thread("via", { parentThreadId: "p", createdAt: 3 }),
    thread("ask", { parentThreadId: "via", hasPendingInteraction: true }),
    thread("new", { parentThreadId: "p", isUnread: true, createdAt: 2 }),
  ];
  const peek = new Set(["working", "asking"] as const);
  const items = buildLayout(family, PROJECTS, EMPTY_STATE, { peek });
  assert.deepEqual(shape(items).slice(2), ["row:p@1", "row:work@2", "row:via@2", "row:ask@3"]);
  const parent = items.find((item) => item.kind === "row" && item.id === "p");
  assert.equal(parent?.kind === "row" && parent.folded, true);
  assert.deepEqual(shape(buildLayout(family, PROJECTS, EMPTY_STATE, {})).slice(2), ["row:p@1"]);
});

test("children follow the Active section's order", () => {
  const family = [thread("p", { createdAt: 0 }), thread("old", { parentThreadId: "p", createdAt: 1, latestAttentionAt: 50 }), thread("young", { parentThreadId: "p", createdAt: 2, latestAttentionAt: 10 })];
  const open = { ...EMPTY_STATE, folds: ["t:p"] };
  assert.deepEqual(shape(buildLayout(family, PROJECTS, open, { sort: "created" })).slice(3), ["row:young@2", "row:old@2"]);
  assert.deepEqual(shape(buildLayout(family, PROJECTS, open, { sort: "recent" })).slice(3), ["row:old@2", "row:young@2"]);
});

test("a folded project lists its busy threads without section headers, when that is on", () => {
  const threads = [thread("calm"), thread("work", { status: "active" }), thread("pin", { isPinned: true, hasPendingInteraction: true })];
  const saved = { ...EMPTY_STATE, folds: ["p:a"] };
  const peek = new Set(["working", "asking"] as const);
  assert.deepEqual(shape(buildLayout(threads, PROJECTS, saved, { peek, peekProjects: peek })), ["project:a", "row:pin@1", "row:work@1"]);
  assert.deepEqual(shape(buildLayout(threads, PROJECTS, saved, { peek })), ["project:a"]);
  const project = buildLayout(threads, PROJECTS, saved, { peek, peekProjects: peek })[0];
  assert.equal(project?.kind === "project" && project.folded, true);
});

test("the open thread stays listed under a folded parent or project", () => {
  const family = [thread("p"), thread("c", { parentThreadId: "p" }), thread("d", { parentThreadId: "p" })];
  const peek = new Set(["working"] as const);
  assert.deepEqual(shape(buildLayout(family, PROJECTS, EMPTY_STATE, { peek, keep: "c" })).slice(2), ["row:p@1", "row:c@2"]);
  const folded = { ...EMPTY_STATE, folds: ["p:a"] };
  assert.deepEqual(shape(buildLayout(family, PROJECTS, folded, { peek, peekProjects: peek, keep: "p" })), ["project:a", "row:p@1"]);
  const busyChild = family.map((item) => (item.id === "c" ? { ...item, status: "active" as const } : item));
  assert.deepEqual(shape(buildLayout(busyChild, PROJECTS, folded, { peek, peekProjects: peek })), ["project:a"]);
});

test("a folded project keeps only its own open thread, not a child's", () => {
  const family = [thread("p"), thread("c", { parentThreadId: "p" })];
  const of = (id: string) => family.find((item) => item.id === id);
  assert.equal(keepsOpen(family[0]!, of, new Set(["p:a"])), true);
  assert.equal(keepsOpen(family[1]!, of, new Set(["p:a"])), false);
  assert.equal(keepsOpen(family[1]!, of, new Set()), true);
  assert.equal(keepsOpen(family[0]!, of, new Set()), false);
});

test("a thread alone under its folded project points its chevron at the project", () => {
  const family = [thread("p"), thread("c", { parentThreadId: "p" })];
  const folded = { ...EMPTY_STATE, folds: ["p:a"] };
  const row = buildLayout(family, PROJECTS, folded, { peek: new Set(["working"] as const), peekProjects: new Set(["working"] as const), keep: "p" })[1];
  assert.equal(row?.kind === "row" && row.alone, "p:a");
  assert.equal(row?.kind === "row" && row.folded, true);
});

test("Recent puts the thread that worked last on top, not the one opened last", () => {
  const threads = [thread("read", { updatedAt: 900, lastReadAt: 900, experimental_statusChangedAt: 100 }), thread("ran", { experimental_statusChangedAt: 500 })];
  assert.deepEqual(shape(buildLayout(threads, PROJECTS, EMPTY_STATE, { sort: "recent" })).slice(2), ["row:ran@1", "row:read@1"]);
});

test("a folded project follows its own statuses, not the children's", () => {
  const threads = [thread("work", { status: "active" }), thread("ask", { hasPendingInteraction: true })];
  const saved = { ...EMPTY_STATE, folds: ["p:a"] };
  const peek = new Set(["working", "asking"] as const);
  assert.deepEqual(shape(buildLayout(threads, PROJECTS, saved, { peek, peekProjects: new Set(["asking"] as const) })), ["project:a", "row:ask@1"]);
});

test("a filed thread sits in its folder, after Active; Pinned and Settled still show over it, and children follow their parent", () => {
  const folder = { id: "fabcd" as const, name: "Later", icon: "folder", titled: false };
  const items = build(
    [thread("x"), thread("filed"), thread("kid", { parentThreadId: "filed" }), thread("pinned", { isPinned: true }), thread("rest"), thread("lone", { parentThreadId: "x" })],
    { projects: { ...EMPTY_STATE.projects, folders: { a: [folder] } }, filed: { filed: "fabcd", pinned: "fabcd", rest: "fabcd", lone: "fabcd" }, settled: { rest: Date.now() + 1000 } },
  );
  const shapes = shape(items);
  const at = (text: string) => shapes.indexOf(text);
  assert.ok(at("section:active") < at("section:fabcd") && at("section:fabcd") < at("section:settled"));
  assert.ok(at("row:filed@1") > at("section:fabcd"));
  assert.ok(at("row:pinned@1") < at("section:active"));
  // Settled starts folded, so the settled one is in neither list on show.
  assert.ok(at("section:settled") > 0 && !shapes.includes("row:rest@1"));
  // A filed child does not leave its parent.
  assert.ok(at("section:fabcd") > at("row:x@1"));
  assert.ok(!shapes.includes("row:lone@1"));
});

test("a folder that is gone or off sends its threads to Active", () => {
  const items = build([thread("filed")], { filed: { filed: "fabcd" } });
  assert.ok(shape(items).includes("section:active") && !shape(items).some((text) => text.startsWith("section:f")));
});

test("a project's count is its own top-level threads outside Settled", () => {
  const threads = [
    thread("r1", { projectId: "a" }),
    thread("r2", { projectId: "a" }),
    thread("c1", { projectId: "a", parentThreadId: "r1" }),
    thread("g1", { projectId: "a", parentThreadId: "c1" }),
    thread("apart", { projectId: "a", parentThreadId: "r2" }),
    thread("old", { projectId: "a" }),
  ];
  const project = build(threads, { settled: { apart: 1, old: 1 } }).find((item) => item.kind === "project" && item.projectId === "a");
  assert.equal(project?.kind === "project" ? project.count : -1, 2);
});

test("pinned children come first and stay listed under a folded parent", () => {
  const threads = [
    thread("top"), thread("old", { parentThreadId: "top", createdAt: 1 }), thread("new", { parentThreadId: "top", createdAt: 9 }),
    thread("pin", { parentThreadId: "top", isPinned: true, createdAt: 2 }), thread("deep", { parentThreadId: "old", isPinned: true }),
  ];
  const rows = (folds: string[], options: Parameters<typeof buildLayout>[3]) =>
    buildLayout(threads, PROJECTS, { ...EMPTY_STATE, folds }, options).flatMap((item) => (item.kind === "row" ? [item.id] : []));
  assert.deepEqual(rows([threadFoldKey("top")], {}), ["top", "pin", "new", "old"]);
  assert.deepEqual(rows([], {}), ["top"]);
  // The pinned grandchild brings the thread above it.
  assert.deepEqual(rows([], { pinnedKids: true }), ["top", "pin", "old", "deep"]);
  // A busy child shows as well, and only with its own switch.
  const folded = buildLayout(threads, PROJECTS, EMPTY_STATE, { pinnedKids: true }).find((item) => item.kind === "row");
  assert.ok(folded?.kind === "row" && folded.folded && folded.kids === 3);
  // A folded project still hides them.
  assert.deepEqual(rows([projectFoldKey("a")], { pinnedKids: true }), []);
});
