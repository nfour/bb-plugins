import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanNote, planTerminals, sharesWorkspace, type CleanTerminal } from "./clean.ts";

const LIVE = "run" + "ning";
const terminal = (id: string, extra: Partial<CleanTerminal> = {}): CleanTerminal => ({ id, threadId: "t", status: LIVE, lastUserInputAt: null, ...extra });

test("closes its own live terminals and keeps one with typed input", () => {
  const plan = planTerminals([terminal("a"), terminal("typed", { lastUserInputAt: 5 }), terminal("other", { threadId: "x" }), terminal("done", { status: "exited" }), terminal("up", { status: "starting" })], "t");
  assert.deepEqual(plan, { close: ["a", "up"], keep: 1 });
});

const workspaces = [{ id: "e", hostId: "h", path: "/w" }, { id: "twin", hostId: "h", path: "/w" }, { id: "far", hostId: "other", path: "/w" }];
const thread = (id: string, environmentId: string | null, status = "idle", isArchived = false) => ({ id, environmentId, status, isArchived });

test("only a thread working now in the same environment holds its ports", () => {
  assert.ok(sharesWorkspace("a", [thread("a", "e"), thread("b", "e", "active")], workspaces));
  assert.equal(sharesWorkspace("a", [thread("a", "e"), thread("b", "e")], workspaces), false);
});

test("the same path under another environment counts, on another machine it does not", () => {
  assert.ok(sharesWorkspace("a", [thread("a", "e"), thread("b", "twin", "active")], workspaces));
  assert.equal(sharesWorkspace("a", [thread("a", "e"), thread("b", "far", "active")], workspaces), false);
});

test("archived threads do not hold a workspace", () => {
  assert.equal(sharesWorkspace("a", [thread("a", "e"), thread("b", "e", "active", true)], workspaces), false);
});

test("an unreadable workspace is treated as shared; no workspace is not", () => {
  assert.ok(sharesWorkspace("a", [thread("a", "gone")], workspaces));
  assert.equal(sharesWorkspace("a", [thread("a", null)], workspaces), false);
});

test("the note names what happened and says nothing otherwise", () => {
  assert.equal(cleanNote({ closed: 0, kept: 0, stopped: [], left: [] }), null);
  assert.equal(cleanNote({ closed: 2, kept: 1, stopped: [3000], left: [5173, 6000] }), "Closed 2 terminals. Stopped :3000. Kept 1 terminal with typed input. Left :5173, :6000 open");
});
