import assert from "node:assert/strict";
import { test } from "node:test";
import { checksWord, queuedMessagesOf, collectMessages, familyEnvironments, fullTextOf, messageOf, messageSeqAt, readWork, replyPreview, reviewWord } from "./hoverWork.ts";

const asking = (id: string, status: string, seq: number) => ({
  type: "system/interaction/lifecycle",
  seq,
  createdAt: seq,
  data: { interaction: { id, status, payload: { kind: "user_question", questions: [{ prompt: "1. Which way?" }, { prompt: "2. And then?" }] } } },
});

const answered = (seq: number, given: unknown) => ({
  type: "system/interaction/lifecycle",
  seq,
  createdAt: seq,
  data: {
    interaction: {
      id: "a",
      status: "resolved",
      payload: { kind: "user_question", questions: [{ id: "q", prompt: "1. Which way?", options: [{ value: "o1", label: "1.1 Left (Recommended)" }, { value: "o2", label: "1.2 Right" }] }] },
      resolution: { kind: "user_answer", answers: { q: given } },
    },
  },
});

test("an answered question stays, with what was picked or typed", () => {
  const picked = collectMessages([], [answered(6, { selected: ["o1"] }), asking("a", "resolving", 5), asking("a", "pending", 4)], 3);
  assert.deepEqual(picked, [{ role: "answered", text: "Which way?", answer: "1.1 Left", at: 6, seq: 6 }]);
  assert.equal(messageOf(answered(6, { selected: [], freeText: " my own " }))?.answer, "my own");
  assert.equal(messageOf(answered(6, {}))?.answer, "Answered");
  assert.equal(fullTextOf(answered(6, { selected: ["o2"] })), "**1. Which way?**\n\n1.2 Right");
});

test("a waiting question is a short message", () => {
  assert.deepEqual(collectMessages([], [asking("a", "pending", 5)], 3), [{ role: "question", text: "Which way? (+1 more)", at: 5, seq: 5 }]);
  assert.deepEqual(collectMessages([], [asking("a", "resolving", 5), asking("a", "pending", 4)], 3), []);
  const asked = new Set<string>();
  collectMessages([], [asking("a", "resolved", 6)], 3, asked);
  assert.deepEqual(collectMessages([], [asking("a", "pending", 4)], 3, asked), []);
  assert.equal(fullTextOf(asking("a", "pending", 4)), "1. Which way?\n\n2. And then?");
  assert.equal(messageOf({ type: "system/interaction/lifecycle", data: { interaction: { status: "pending", payload: { kind: "approval" } } } })?.text, "Waiting for your approval");
});

test("a reply preview is one plain paragraph", () => {
  assert.equal(replyPreview("## Done\n\n- [x] **Fixed** the `row`\n  > see [notes](http://x)\n\n---\n\n🟡\n\n```ts\ncode()\n```\nEnd"), "Done Fixed the row see notes End");
  assert.equal(replyPreview("Open\n<details><summary>x</summary>\nproof\n</details>\nClose"), "Open Close");
  const long = replyPreview("word ".repeat(1000));
  assert.ok(long.length <= 1201 && long.endsWith("…"));
});

const said = (text: string, initiator = "user") => ({ type: "client/turn/requested", data: { initiator, input: [{ type: "text", text }, { type: "image" }] } });
const reply = (text: string) => ({ type: "item/completed", data: { item: { type: "agentMessage", text } } });

test("people and the agent are told apart, and tool rows are not messages", () => {
  assert.deepEqual(messageOf({ ...said("**Do** it"), createdAt: 42, seq: 7 }), { role: "user", text: "Do it", at: 42, seq: 7 });
  assert.deepEqual(messageOf(reply("Done")), { role: "agent", text: "Done", at: null, seq: null });
  assert.equal(messageOf(said("from the system", "system"))?.role, "notice");
  assert.equal(messageOf(reply("   ")), null);
  assert.equal(messageOf({ type: "item/completed", data: { item: { type: "commandExecution", text: "no" } } }), null);
  assert.equal(messageOf({ type: "client/turn/requested", data: null }), null);
});

test("collecting stops at the limit, across pages", () => {
  const found = collectMessages([], [reply("c"), { type: "item/completed", data: {} }, said("b")], 3);
  assert.equal(found.length, 2);
  collectMessages(found, [reply("a"), said("older")], 3);
  assert.deepEqual(found.map((message) => message.text), ["c", "b", "a"]);
});

test("a family's environments start with the thread's own and survive a loop", () => {
  const rows = [
    { id: "a", parentThreadId: "c", environment: { id: "e1" } },
    { id: "b", parentThreadId: "a", environment: { id: "e2" } },
    { id: "c", parentThreadId: "b", environment: { id: "e3" } },
    { id: "d", parentThreadId: "a", environment: { id: "e1" } },
    { id: "z", parentThreadId: "a", isArchived: true, environment: { id: "e9" } },
  ];
  assert.deepEqual(familyEnvironments(rows, rows[0]!, 12), ["e1", "e2", "e3"]);
  assert.deepEqual(familyEnvironments(rows, rows[0]!, 2), ["e1", "e2"]);
});

const pull = (number: number, state = "open", url = `https://github.com/o/r/pull/${number}`) => ({
  outcome: "available",
  pullRequest: { number, title: `PR ${number}`, state, url, checks: { state: "passing", totalCount: 3, passedCount: 3, failedCount: 0 }, review: { state: "approved" } },
});

test("work joins changes and pull requests, once each", () => {
  const git = {
    e1: { outcome: "available", workspace: { workingTree: { fileCount: 2, insertions: 5, deletions: 1 }, mergeBase: { fileCount: 4, insertions: 40, deletions: 7 } } },
    e2: { outcome: "unavailable" },
  };
  const work = readWork(["e1", "e2", "e3"], git, { e1: pull(7), e2: pull(8, "merged"), e3: pull(7) }, "e1");
  assert.deepEqual(work.changes, { files: 2, insertions: 5, deletions: 1 });
  assert.deepEqual(work.prs.map((pr) => [pr.number, pr.state, pr.files, pr.insertions]), [[7, "open", 4, 40], [8, "merged", 0, 0]]);
});

test("clean trees, bad rows and unsafe links show nothing", () => {
  const git = { e1: { outcome: "available", workspace: { workingTree: { fileCount: 0 } } } };
  const work = readWork(["e1", "e2", "e3"], git, { e1: { outcome: "absent" }, e2: pull(1, "weird"), e3: pull(2, "open", "javascript:alert(1)") }, "e1");
  assert.deepEqual(work, { changes: null, prs: [] });
});

test("check and review words", () => {
  const base = { checksPassed: 2, checksFailed: 1, checksTotal: 3 };
  assert.equal(checksWord({ ...base, checks: "failing" }), "✕ 1/3");
  assert.equal(checksWord({ ...base, checks: "pending" }), "… 2/3");
  assert.equal(checksWord({ ...base, checks: "passing" }), "✓ 2/3");
  assert.equal(checksWord({ ...base, checks: "no_checks" }), "");
  assert.equal(reviewWord("changes_requested"), "Changes");
  assert.equal(reviewWord("none"), "");
});

test("the full view keeps a message as written", () => {
  assert.equal(fullTextOf({ type: "item/completed", data: { item: { type: "agentMessage", text: "# Title\n\n- **a**" } } }), "# Title\n\n- **a**");
  assert.equal(fullTextOf({ type: "client/turn/requested", data: { input: [{ type: "text", text: "one" }, { type: "image" }, { type: "text", text: "two" }] } }), "one\n\ntwo");
  assert.equal(fullTextOf({ type: "item/completed", data: { item: { type: "commandExecution", text: "no" } } }), null);
});

const request = (data: Record<string, unknown>) => ({ type: "client/turn/requested", seq: 9, createdAt: 9, data });
const textInput = (value: string) => [{ type: "text", text: value, mentions: [] }];

test("a message from another thread names its sender, without bb's marker", () => {
  const message = messageOf(request({ initiator: "agent", senderThreadId: "thr_a", input: textInput("[bb message from thread:thr_a]\n\nFixed it.") }));
  assert.deepEqual(message, { role: "relay", text: "Fixed it.", fromThread: "thr_a", at: 9, seq: 9 });
  assert.equal(fullTextOf(request({ initiator: "agent", input: textInput("[bb message from thread:thr_a]\n\nFixed **it**.") })), "Fixed **it**.");
});

test("bb's child reports and automations are notices", () => {
  const child = messageOf(request({ initiator: "system", systemMessageSubject: { kind: "thread", threadName: "Scan", outcomes: [{ status: "completed" }] }, input: textInput("[bb system]\n\n@thread:thr_b completed:\n\nAll done") }));
  assert.deepEqual(child, { role: "notice", label: "Scan completed", text: "All done", at: 9, seq: 9 });
  const batch = messageOf(request({ initiator: "system", systemMessageSubject: { kind: "thread-batch", count: 2 }, input: textInput("[bb system]\n\nChild thread updates:") }));
  assert.equal(batch?.label, "2 child threads updated");
  const due = messageOf(request({ initiator: "user", originPluginId: "automations", input: textInput("[bb automation due:auto_x]\n\nRun routine.") }));
  assert.deepEqual(due, { role: "notice", label: "Automation", text: "Run routine.", at: 9, seq: 9 });
});

test("an image alone is still a message, and agent-only parts are not shown", () => {
  const image = messageOf(request({ initiator: "user", input: [{ type: "localImage", path: "a.png" }] }));
  assert.deepEqual(image, { role: "user", text: "", attached: "1 image", at: 9, seq: 9 });
  const quiet = messageOf(request({ initiator: "user", input: [...textInput("Seen"), { type: "text", text: "secret", visibility: "agent-only" }] }));
  assert.equal(quiet?.text, "Seen");
});

test("failures show once, and an error being retried does not", () => {
  const error = (type: string, seq: number, extra = {}) => ({ type, seq, createdAt: seq, data: { message: "Overloaded", ...extra } });
  assert.equal(messageOf(error("provider/error", 3, { willRetry: true })), null);
  const found = collectMessages([], [error("system/error", 4), error("provider/error", 3)], 5);
  assert.deepEqual(found, [{ role: "failed", label: "Error", text: "Overloaded", at: 4, seq: 4 }]);
  assert.equal(messageOf({ type: "system/thread/interrupted", seq: 5, createdAt: 5, data: {} })?.label, "Stopped");
});

test("what waits to go is listed, without what is already going or bb's retries", () => {
  const entry = (id: string, state: string, extra: Record<string, unknown> = {}) => ({ id, state, sendAt: null, payload: { kind: "message" }, content: textInput(`Say ${id}`), ...extra });
  const rows = queuedMessagesOf([
    entry("a", "queued"),
    entry("b", "claimed"),
    entry("c", "queued", { payload: { kind: "retry" } }),
    entry("d", "scheduled", { sendAt: 500 }),
    entry("e", "failed_exhausted"),
    entry("f", "waiting", { content: [{ type: "localImage", path: "a.png" }] }),
    entry("g", "queued", { content: [{ type: "text", text: "secret", visibility: "agent-only" }] }),
  ]);
  assert.deepEqual(rows.map((row) => [row.queuedId, row.label]), [["a", "Queued"], ["d", "Scheduled"], ["e", "Not sent"], ["f", "Queued"]]);
  assert.equal(rows[1]!.sendAt, 500);
  assert.equal(rows[3]!.attached, "1 image");
  assert.equal(rows[0]!.seq, null);
});

test("a moment in a thread belongs to the newest message at or before it", () => {
  const reply = (seq: number, createdAt: number) => ({ seq, createdAt, type: "item/completed", data: { item: { type: "agentMessage", text: `Reply ${seq}` } } });
  const tool = { seq: 25, createdAt: 250, type: "item/completed", data: { item: { type: "commandExecution" } } };
  const events = [reply(30, 300), tool, reply(20, 200), reply(10, 100)];
  assert.equal(messageSeqAt(events, 260), 20);
  assert.equal(messageSeqAt(events, 300), 30);
  assert.equal(messageSeqAt(events, 50), null);
});
