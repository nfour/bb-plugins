import assert from "node:assert/strict";
import { test } from "node:test";
import { sectionFoldKey } from "./layout.ts";
import { activityByProject, activityKinds, activityLabel, attachProjectActivity, createActivityPaint, readActivity, pillKinds, showsTopStatus } from "./projectActivity.ts";

const thread = (id: string, extra: Record<string, unknown> = {}) =>
  ({ id, projectId: "p", parentThreadId: null, isPinned: false, isHidden: false, status: "idle", isArchived: false, isUnread: false, hasPendingInteraction: false, queuedWork: "none", latestAttentionAt: 0, ...extra }) as never;

const savedWith = (settled: Record<string, number> = {}, superPins: string[] = [], sections: Record<string, unknown> = {}) => ({ settled, superPins, projects: { sections } }) as never;

test("each thread counts once, under what most needs the reader", () => {
  const found = activityByProject(
    [
      thread("a", { hasPendingInteraction: true, status: "active", isUnread: true }),
      thread("b", { status: "active", isUnread: true }),
      thread("c", { isUnread: true }),
      thread("d"),
      thread("e", { isArchived: true, status: "active" }),
      thread("f", { projectId: "q", isUnread: true }),
    ],
    savedWith(),
  );
  assert.deepEqual(found.get("p:p"), { asking: 1, working: 1, failed: 0, tasks: 0, unread: 1 });
  assert.deepEqual(found.get("p:q"), { asking: 0, working: 0, failed: 0, tasks: 0, unread: 1 });
});

test("an unread thread resting in Settled is quiet, a woken one is not", () => {
  assert.equal(activityByProject([thread("a", { isUnread: true, latestAttentionAt: 5 })], savedWith({ a: 10 })).size, 0);
  assert.equal(activityByProject([thread("a", { isUnread: true, latestAttentionAt: 15 })], savedWith({ a: 10 })).get("p:p")?.unread, 1);
});

test("a section counts the rows under it", () => {
  const key = (section: "active" | "settled" | "pinned") => sectionFoldKey("p", section);
  const found = activityByProject(
    [
      thread("parent", { parentThreadId: null, isUnread: true }),
      thread("child", { parentThreadId: "parent", status: "active" }),
      thread("alone", { parentThreadId: null, status: "active" }),
    ],
    savedWith(),
  );
  assert.deepEqual(found.get(key("active")), { asking: 0, working: 2, failed: 0, tasks: 0, unread: 1 });
  assert.deepEqual(found.get("p:p"), { asking: 0, working: 2, failed: 0, tasks: 0, unread: 1 });
});

test("a thread counts for every parent above it, not for itself", () => {
  const found = activityByProject(
    [thread("top"), thread("mid", { parentThreadId: "top" }), thread("low", { parentThreadId: "mid", hasPendingInteraction: true })],
    savedWith(),
  );
  assert.equal(found.get("t:top")?.asking, 1);
  assert.equal(found.get("t:mid")?.asking, 1);
  assert.equal(found.has("t:low"), false);
});

test("a Super Pin's family counts for its project and no section", () => {
  const found = activityByProject(
    [thread("top", { parentThreadId: null, status: "active" }), thread("kid", { parentThreadId: "top", hasPendingInteraction: true })],
    savedWith({}, ["top"]),
  );
  assert.deepEqual(found.get("p:p"), { asking: 1, working: 1, failed: 0, tasks: 0, unread: 0 });
  assert.deepEqual(found.get("p:super"), { asking: 1, working: 1, failed: 0, tasks: 0, unread: 0 });
  assert.equal(found.has(sectionFoldKey("p", "active")), false);
  assert.equal(found.has(sectionFoldKey("p", "active")), false);
});

test("the label names only what is there", () => {
  assert.equal(activityLabel({ asking: 1, working: 0, failed: 0, tasks: 0, unread: 3 }), "waiting for you, unread");
  assert.deepEqual(activityKinds({ asking: 2, working: 0, failed: 0, tasks: 0, unread: 1 }), ["asking", "unread"]);
  assert.deepEqual(activityKinds({ asking: 0, working: 0, failed: 0, tasks: 0, unread: 0 }), []);
  assert.deepEqual(readActivity("1:2:0:0:3"), { asking: 1, working: 2, failed: 0, tasks: 0, unread: 3 });
});

test("only the project whose line changed wakes", () => {
  const paint = createActivityPaint();
  let p = 0;
  let q = 0;
  paint.subscribe("p", () => (p += 1));
  paint.subscribe("q", () => (q += 1));
  paint.update(new Map([["p", { asking: 0, working: 1, failed: 0, tasks: 0, unread: 0 }]]));
  paint.update(new Map([["p", { asking: 0, working: 1, failed: 0, tasks: 0, unread: 0 }]]));
  assert.equal(p, 1);
  assert.equal(q, 0);
  paint.update(new Map());
  assert.equal(p, 2);
});

test("a change that moves none of these facts does not recount", () => {
  const rows = new Map([["a", thread("a")]]) as Map<string, never>;
  let changed: (ids: readonly string[]) => void = () => {};
  let counted = 0;
  const paint = { update: () => (counted += 1) } as never;
  const stop = attachProjectActivity(
    {
      threads: () => rows.values(),
      getThread: (id) => rows.get(id),
      getSaved: () => savedWith(),
      subscribeChanges: (listener) => ((changed = listener), () => {}),
      subscribeSaved: () => () => {},
    },
    paint,
  );
  assert.equal(counted, 1);
  changed(["a"]);
  assert.equal(counted, 1);
  rows.set("a", thread("a", { isUnread: true }));
  changed(["a"]);
  assert.equal(counted, 2);
  stop();
});

test("background tasks and failures are their own kinds, not working", () => {
  assert.deepEqual(activityKinds({ asking: 0, working: 0, failed: 1, tasks: 2, unread: 0 }), ["failed", "tasks"]);
  assert.equal(activityLabel({ asking: 0, working: 0, failed: 0, tasks: 1, unread: 0 }), "background tasks");
});

test("projects and parent threads show one status, the most pressing", () => {
  const activity = { asking: 0, working: 1, failed: 0, tasks: 2, unread: 1 };
  assert.deepEqual(pillKinds(activity, showsTopStatus("p:proj")), ["working"]);
  assert.deepEqual(pillKinds(activity, showsTopStatus("t:thr")), ["working"]);
  assert.deepEqual(pillKinds(activity, showsTopStatus("s:proj:active")), ["working", "tasks", "unread"]);
  assert.equal(showsTopStatus("p:super"), false);
});

test("a folder shows its top status open or folded, like a parent; built-in sections only when folded", () => {
  assert.equal(showsTopStatus(sectionFoldKey("proj_a", "fabcd")), true);
  assert.equal(showsTopStatus(sectionFoldKey("proj_a", "settled")), false);
  assert.equal(showsTopStatus(sectionFoldKey("proj_a", "active")), false);
});
