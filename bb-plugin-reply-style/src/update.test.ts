import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY, NOTICE, announce, envFor, markTold, noticeFor, readState } from "./update.ts";

test("before any announcement no chat is restarted or told", () => {
  assert.deepEqual(envFor(EMPTY), []);
  assert.equal(noticeFor(EMPTY, "a").notice, null);
});

test("a version changes the environment value", () => {
  const one = announce(EMPTY);
  const two = announce(one);
  assert.equal(envFor(one)[0].value, "1");
  assert.equal(envFor(two)[0].value, "2");
});

test("each chat is told once per version", () => {
  const first = noticeFor(announce(EMPTY), "a");
  assert.equal(first.notice, NOTICE);
  assert.equal(noticeFor(first.next, "a").notice, null);
  assert.equal(noticeFor(first.next, "b").notice, NOTICE);
  assert.equal(noticeFor(announce(first.next), "a").notice, NOTICE);
});

test("a chat created on this version is not told", () => {
  assert.equal(noticeFor(markTold(announce(EMPTY), "new"), "new").notice, null);
});

test("damaged stored state reads as empty", () => {
  for (const bad of [null, 1, {}, { version: -1 }, { version: 1.5 }]) assert.deepEqual(readState(bad), EMPTY);
  assert.deepEqual(readState({ version: 2, told: ["a", 3] }), { version: 2, told: ["a"] });
});
