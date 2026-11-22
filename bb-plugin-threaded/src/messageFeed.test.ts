import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { createFeed } from "./messageFeed.ts";

const TIMES = { first: 100, wait: 800, most: 3000, settle: 2000 };
const flush = async () => {
  for (let turn = 0; turn < 5; turn += 1) await Promise.resolve();
};
const step = async (ms: number) => {
  mock.timers.tick(ms);
  await flush();
};

function setup(answers: (() => Promise<number>) | null = null) {
  let reads = 0;
  let next = 1;
  const read = () => {
    reads += 1;
    return answers ? answers() : Promise.resolve(next);
  };
  const feed = createFeed(read, TIMES, (a, b) => a === b);
  const stop = feed.subscribe(() => undefined);
  return { feed, stop, reads: () => reads, say: (value: number) => (next = value) };
}

test("a reader's first look reads once and leaves no timer behind", async () => {
  mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const { feed, reads } = setup();
  feed.poke();
  await step(100);
  assert.equal(reads(), 1);
  assert.equal(feed.get(), 1);
  await step(60_000);
  assert.equal(reads(), 1);
  mock.timers.reset();
});

test("a message written just after the thread's last change is still picked up", async () => {
  mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const { feed, reads, say } = setup();
  feed.poke();
  await step(100);
  feed.poke();
  await step(800);
  assert.equal(reads(), 2);
  say(2);
  await step(2000);
  assert.equal(reads(), 3);
  assert.equal(feed.get(), 2);
  await step(60_000);
  assert.equal(reads(), 3);
  mock.timers.reset();
});

test("a steady stream of changes cannot put a read off for long", async () => {
  mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const { feed, reads } = setup();
  feed.poke();
  await step(100);
  for (let at = 0; at < 3000; at += 500) {
    feed.poke();
    await step(500);
  }
  assert.equal(reads(), 2);
  mock.timers.reset();
});

test("a change during a read is read again, and a failed read is retried once", async () => {
  mock.timers.enable({ apis: ["setTimeout", "Date"] });
  let finish: (value: number) => void = () => undefined;
  let mode: "hold" | "fail" = "hold";
  const { feed, reads } = setup(() => (mode === "fail" ? Promise.reject(new Error("no")) : new Promise((done) => (finish = done))));
  feed.poke();
  await step(100);
  feed.poke();
  finish(1);
  await flush();
  mode = "fail";
  await step(800);
  assert.equal(reads(), 2);
  await step(2000);
  assert.equal(reads(), 3);
  await step(60_000);
  assert.equal(reads(), 3);
  assert.equal(feed.get(), 1);
  mock.timers.reset();
});

test("nothing is read once the last reader has gone", async () => {
  mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const { feed, stop, reads } = setup();
  feed.poke();
  await step(100);
  feed.poke();
  stop();
  await step(60_000);
  assert.equal(reads(), 1);
  mock.timers.reset();
});
