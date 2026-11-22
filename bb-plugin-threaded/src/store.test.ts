import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY_STATE } from "./shared.ts";
import { createStore, restsSettled, type StoreThread } from "./store.ts";

const thread = (id: string, extra: Partial<StoreThread> = {}): StoreThread => ({
  id,
  projectId: "p",
  parentThreadId: null,
  status: "idle",
  hasPendingInteraction: false,
  isPinned: false,
  pinnedAt: null,
  pinSortKey: null,
  isArchived: false,
  isHidden: false,
  createdAt: 1,
  ...extra,
});

function counted(store: ReturnType<typeof createStore>, ids: string[]) {
  const wakes: Record<string, number> = {};
  for (const id of ids) {
    wakes[id] = 0;
    store.subscribeThread(id, () => (wakes[id] += 1));
  }
  return wakes;
}

test("an unchanged array wakes nothing and keeps the layout", () => {
  const store = createStore();
  const list = [thread("a"), thread("b")];
  store.ingest(list);
  const wakes = counted(store, ["a", "b"]);
  const version = store.getLayoutVersion();
  assert.deepEqual(store.ingest([...list]), { changed: [], layout: false });
  assert.deepEqual(wakes, { a: 0, b: 0 });
  assert.equal(store.getLayoutVersion(), version);
});

test("a new object wakes only its row; a change the layout ignores keeps the layout", () => {
  const store = createStore();
  const a = thread("a");
  const b = thread("b");
  store.ingest([a, b]);
  const wakes = counted(store, ["a", "b"]);
  const result = store.ingest([{ ...a, status: "active", isPinned: false }, b].map((item, index) => (index === 0 ? { ...a, status: "starting" } : item)));
  assert.deepEqual(result, { changed: ["a"], layout: true });
  assert.deepEqual(wakes, { a: 1, b: 0 });
  const busy = store.getThread("a")!;
  assert.deepEqual(store.ingest([{ ...busy, status: "active" }, b]), { changed: ["a"], layout: false });
  assert.deepEqual(wakes, { a: 2, b: 0 });
});

test("adding and removing threads changes the layout and wakes the removed row", () => {
  const store = createStore();
  const a = thread("a");
  const b = thread("b");
  store.ingest([a, b]);
  const wakes = counted(store, ["b"]);
  assert.deepEqual(store.ingest([a]), { changed: ["b"], layout: true });
  assert.equal(wakes.b, 1);
  assert.equal(store.getThread("b"), undefined);
  assert.deepEqual(store.ingest([a, b]), { changed: ["b"], layout: true });
});

test("a swap of one thread for another of the same count is seen", () => {
  const store = createStore();
  const a = thread("a");
  store.ingest([a, thread("b")]);
  assert.deepEqual(store.ingest([a, thread("c")]).layout, true);
  assert.equal(store.getThread("b"), undefined);
  assert.equal(store.size, 2);
});

test("a thread switch wakes no row: the painter moves the highlight", () => {
  const store = createStore();
  store.ingest([thread("a"), thread("b"), thread("c")]);
  const wakes = counted(store, ["a", "b", "c"]);
  store.setActive("a");
  store.setActive("b");
  store.setActive("b");
  assert.deepEqual(wakes, { a: 0, b: 0, c: 0 });
  assert.equal(store.isActive("b"), true);
});

test("a fold shows at once, and a failed write puts it back", async () => {
  const store = createStore();
  const saving = store.fold("p:x", true, async () => {
    assert.deepEqual(store.getSaved().folds, ["p:x"]);
    throw new Error("offline");
  });
  assert.equal(await saving, false);
  assert.deepEqual(store.getSaved().folds, []);
});

test("another window's fold waits behind our own write to that key", async () => {
  const store = createStore();
  let finish = () => {};
  const saving = store.fold("p:x", true, () => new Promise<void>((resolve) => (finish = resolve)));
  store.apply({ kind: "fold", key: "p:x", on: false });
  assert.deepEqual(store.getSaved().folds, ["p:x"]);
  store.apply({ kind: "fold", key: "p:y", on: true });
  assert.deepEqual(store.getSaved().folds, ["p:x", "p:y"]);
  finish();
  await saving;
  store.apply({ kind: "fold", key: "p:x", on: false });
  assert.deepEqual(store.getSaved().folds, ["p:y"]);
});

test("loading the saved state keeps a fold still being written", async () => {
  const store = createStore();
  let finish = () => {};
  const saving = store.fold("p:x", true, () => new Promise<void>((resolve) => (finish = resolve)));
  store.load({ ...EMPTY_STATE, folds: ["p:z"] });
  assert.deepEqual(store.getSaved().folds.sort(), ["p:x", "p:z"]);
  finish();
  await saving;
});

test("the active listeners hear a switch, and only a real one", () => {
  const store = createStore<StoreThread>();
  let heard = 0;
  const stop = store.subscribeActive(() => (heard += 1));
  store.setActive("a");
  store.setActive("a");
  store.setActive("b");
  assert.equal(heard, 2);
  assert.equal(store.getActive(), "b");
  stop();
  store.setActive("c");
  assert.equal(heard, 2);
});

test("new attention moves the list only while the sort reads it, or for a thread that needs the reader", () => {
  const store = createStore();
  store.ingest([thread("a", { latestAttentionAt: 1 })]);
  assert.equal(store.ingest([thread("a", { latestAttentionAt: 2 })]).layout, false);
  store.setAttentionSort(true);
  assert.equal(store.ingest([thread("a", { latestAttentionAt: 3 })]).layout, true);
  assert.equal(store.ingest([thread("a", { latestAttentionAt: 4, status: "active" })]).layout, true);
  assert.equal(store.ingest([thread("a", { latestAttentionAt: 5, status: "active" })]).layout, false);
  store.setAttentionSort(false);
  store.ingest([thread("a", { latestAttentionAt: 5, hasPendingInteraction: true })]);
  assert.equal(store.ingest([thread("a", { latestAttentionAt: 6, hasPendingInteraction: true })]).layout, true);
});

test("a woken settled thread no longer rests", () => {
  const settled = { a: 10 };
  assert.equal(restsSettled(thread("a", { latestAttentionAt: 10 }), settled), true);
  assert.equal(restsSettled(thread("a", { latestAttentionAt: 11 }), settled), false);
  assert.equal(restsSettled(thread("a", { hasPendingInteraction: true }), settled), false);
  assert.equal(restsSettled(thread("a", { queuedWork: "queued" }), settled), false);
  assert.equal(restsSettled(thread("b"), settled), false);
});

test("the list is told once when the saved state will not arrive", () => {
  const store = createStore();
  let heard = 0;
  store.subscribeSaved(() => (heard += 1));
  assert.equal(store.isLoaded(), false);
  store.markLoaded();
  store.markLoaded();
  assert.equal(store.isLoaded(), true);
  assert.equal(heard, 1);
});
