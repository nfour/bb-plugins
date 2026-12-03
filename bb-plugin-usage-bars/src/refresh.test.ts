import { strict as assert } from "node:assert";
import { afterEach, beforeEach, mock, test } from "node:test";
import { AWAY_MS, FRESH_MS, Refresher, RESET_LAG_MS, RETRY_MS, SLOW_MS } from "./refresh.ts";

beforeEach(() => mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 }));
afterEach(() => mock.timers.reset());

/** Lets the read's promise chain settle. */
const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

function setup(reset: number | null = null) {
  const reads: number[] = [];
  let away = false;
  const r = new Refresher({
    away: () => away,
    now: () => Date.now(),
    read: async (maxAgeMs) => {
      reads.push(maxAgeMs);
      return reset;
    },
  });
  return {
    r,
    reads,
    hide: () => {
      away = true;
      r.visibility();
    },
    show: () => {
      away = false;
      r.visibility();
    },
  };
}

test("reads on start and every half hour while in view", async () => {
  const { r, reads } = setup();
  r.start();
  await flush();
  assert.deepEqual(reads, [AWAY_MS]);
  mock.timers.tick(SLOW_MS - 1);
  await flush();
  assert.equal(reads.length, 1);
  mock.timers.tick(1);
  await flush();
  assert.deepEqual(reads, [AWAY_MS, SLOW_MS]);
  r.stop();
});

test("nothing is read while away; a signal then is read once on the way back", async () => {
  const { r, reads, hide, show } = setup();
  r.start();
  await flush();
  hide();
  r.stale();
  r.stale();
  mock.timers.tick(SLOW_MS * 3);
  await flush();
  assert.equal(reads.length, 1);
  show();
  await flush();
  assert.deepEqual(reads, [AWAY_MS, FRESH_MS]);
  r.stop();
});

test("a short absence keeps the schedule; a long one reads on return", async () => {
  const { r, reads, hide, show } = setup();
  r.start();
  await flush();
  hide();
  mock.timers.tick(AWAY_MS - 1);
  show();
  await flush();
  assert.equal(reads.length, 1);
  hide();
  mock.timers.tick(AWAY_MS);
  show();
  await flush();
  assert.deepEqual(reads, [AWAY_MS, AWAY_MS]);
  r.stop();
});

test("a signal while in view reads at once; signals during a read are folded into one more", async () => {
  const { r, reads } = setup();
  r.start();
  r.stale();
  r.stale();
  await flush();
  await flush();
  assert.deepEqual(reads, [AWAY_MS, FRESH_MS]);
  r.stop();
});

test("a window's reset is read just after it passes", async () => {
  const { r, reads } = setup(10_000);
  r.start();
  await flush();
  mock.timers.tick(10_000 + RESET_LAG_MS - 1);
  await flush();
  assert.equal(reads.length, 1);
  mock.timers.tick(1);
  await flush();
  assert.deepEqual(reads, [AWAY_MS, FRESH_MS]);
  r.stop();
});

test("a failed read is retried after 15 s, 1 min, 5 min, then every half hour once it works", async () => {
  const reads: number[] = [];
  let fail = true;
  const r = new Refresher({
    away: () => false,
    now: () => Date.now(),
    read: async (maxAgeMs) => {
      reads.push(maxAgeMs);
      if (fail) throw new Error("down");
      return null;
    },
  });
  r.start();
  await flush();
  for (const wait of RETRY_MS) {
    const before = reads.length;
    mock.timers.tick(wait - 1);
    await flush();
    assert.equal(reads.length, before);
    mock.timers.tick(1);
    await flush();
    assert.equal(reads.length, before + 1);
  }
  mock.timers.tick(RETRY_MS[2]);
  await flush();
  assert.equal(reads.length, 5, "the last wait repeats");
  fail = false;
  mock.timers.tick(RETRY_MS[2]);
  await flush();
  assert.equal(reads.length, 6);
  mock.timers.tick(SLOW_MS - 1);
  await flush();
  assert.equal(reads.length, 6, "back to the half hour");
  r.stop();
});

test("short absences do not push the half-hourly read back", async () => {
  const { r, reads, hide, show } = setup();
  r.start();
  await flush();
  for (let i = 0; i < 3; i++) {
    mock.timers.tick(10 * 60_000 - 60_000);
    hide();
    mock.timers.tick(60_000);
    show();
    await flush();
  }
  mock.timers.tick(1);
  await flush();
  assert.equal(reads.length, 2, "read at 30 min despite three 1-min absences");
  r.stop();
});

test("a signal during a read, then going away, is owed rather than read in the background", async () => {
  let release: (v: null) => void = () => {};
  const reads: number[] = [];
  let away = false;
  const r = new Refresher({
    away: () => away,
    now: () => Date.now(),
    read: (maxAgeMs) => {
      reads.push(maxAgeMs);
      return new Promise((resolve) => (release = resolve));
    },
  });
  r.start();
  r.stale();
  away = true;
  r.visibility();
  release(null);
  await flush();
  assert.equal(reads.length, 1);
  away = false;
  r.visibility();
  await flush();
  assert.deepEqual(reads, [AWAY_MS, FRESH_MS]);
  r.stop();
});

test("stop ends every timer", async () => {
  const { r, reads } = setup(1_000);
  r.start();
  await flush();
  r.stop();
  mock.timers.tick(SLOW_MS * 2);
  r.stale();
  await flush();
  assert.equal(reads.length, 1);
});
