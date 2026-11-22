import assert from "node:assert/strict";
import { test } from "node:test";
import { checksWord, collectMessages, familyEnvironments, fullTextOf, messageOf, readWork, replyPreview, reviewWord } from "./hoverWork.ts";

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

test("messages come from people and the agent, and nothing else", () => {
  assert.deepEqual(messageOf({ ...said("**Do** it"), createdAt: 42, seq: 7 }), { role: "user", text: "Do it", at: 42, seq: 7 });
  assert.deepEqual(messageOf(reply("Done")), { role: "agent", text: "Done", at: null, seq: null });
  assert.equal(messageOf(said("from the system", "system")), null);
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
