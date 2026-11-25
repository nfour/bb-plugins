import assert from "node:assert/strict";
import { test } from "node:test";
import { addNotice, cleanNotice, EMPTY_HEAD, MAX_NOTICE_BODY, MAX_NOTICES, NOTICE_CHUNK, noticeAt, plainNotice, readNoticeChunk, readNoticeHead, readNoticeSignal, type Notice, type NoticeHead } from "./notices.ts";

const notice = (id: string, extra: Partial<Notice> = {}): Notice => ({ id, at: 1000, title: "A thread", body: "Done", threadId: "t", ...extra });
const signal = (extra: Record<string, unknown> = {}, payload: Record<string, unknown> = {}) =>
  JSON.stringify({ type: "plugin-signal", pluginId: "push-notifications", channel: "notification", payload: { id: "n1", title: "PR opened", body: "By someone", threadId: null, channels: ["web"], ...payload }, ...extra });

test("a full chunk starts the next, and every notice is counted", () => {
  let head: NoticeHead = EMPTY_HEAD;
  let chunk: Notice[] = [];
  for (let index = 0; index <= NOTICE_CHUNK; index += 1) ({ head, chunk } = addNotice(head, chunk, notice(`n${index}`)));
  assert.deepEqual(head, { chunk: 1, total: NOTICE_CHUNK + 1, unseen: NOTICE_CHUNK + 1 });
  assert.deepEqual(chunk.map((item) => item.id), [`n${NOTICE_CHUNK}`]);
});

test("positions count from the newest across chunks", () => {
  const head = { chunk: 2, total: 2 * NOTICE_CHUNK + 3, unseen: 0 };
  assert.deepEqual(noticeAt(head, 0), { chunk: 2, index: 2 });
  assert.deepEqual(noticeAt(head, 2), { chunk: 2, index: 0 });
  assert.deepEqual(noticeAt(head, 3), { chunk: 1, index: NOTICE_CHUNK - 1 });
  assert.deepEqual(noticeAt(head, head.total - 1), { chunk: 0, index: 0 });
  assert.equal(noticeAt(head, head.total), null);
});

test("BB's notification broadcast is read, with or without a thread", () => {
  assert.deepEqual(readNoticeSignal(signal(), 5), { id: "n1", at: 5, title: "PR opened", body: "By someone", threadId: null });
  assert.equal(readNoticeSignal(signal({}, { threadId: "thr_a" }), 5)?.threadId, "thr_a");
});

test("other socket messages are ignored", () => {
  assert.equal(readNoticeSignal(signal({ pluginId: "burn" }), 5), null);
  assert.equal(readNoticeSignal(signal({ channel: "notification-dismiss" }), 5), null);
  assert.equal(readNoticeSignal(signal({}, { title: 3 }), 5), null);
  assert.equal(readNoticeSignal('{"type":"plugin-signal","pluginId":"push-notifications"', 5), null);
});

test("saved values are checked and text is bounded", () => {
  assert.deepEqual(readNoticeHead("nope"), EMPTY_HEAD);
  assert.deepEqual(readNoticeHead({ chunk: 2, total: -1, unseen: 1.5 }), { chunk: 2, total: 0, unseen: 0 });
  assert.deepEqual(readNoticeChunk([notice("a"), { id: 1 }]).map((item) => item.id), ["a"]);
  assert.equal(cleanNotice(notice("a", { body: "x".repeat(MAX_NOTICE_BODY * 2) })).body.length, MAX_NOTICE_BODY);
});

test("a row shows a notification's text without its markdown", () => {
  assert.equal(plainNotice("**Body** of `the` *note*"), "Body of the note");
  assert.equal(plainNotice("# Heading\n- [a link](https://example.com)\nnext"), "Heading a link next");
  assert.equal(plainNotice("2 * 3 stays"), "2 * 3 stays");
});

test("only the newest notifications are kept, a chunk at a time, and positions still find them", () => {
  let head: NoticeHead = EMPTY_HEAD;
  let chunk: Notice[] = [];
  const dropped: number[] = [];
  for (let index = 0; index < MAX_NOTICES + NOTICE_CHUNK + 5; index += 1) {
    const next = addNotice(head, chunk, notice(`n${index}`));
    ({ head, chunk } = next);
    if (next.drop !== null) dropped.push(next.drop);
  }
  assert.deepEqual(dropped, [0, 1]);
  assert.equal(head.chunk, 11);
  assert.equal(head.total, 5 + MAX_NOTICES - NOTICE_CHUNK);
  assert.deepEqual(noticeAt(head, 0), { chunk: 11, index: 4 });
  assert.deepEqual(noticeAt(head, head.total - 1), { chunk: 2, index: 0 });
  assert.equal(noticeAt(head, head.total), null);
});
