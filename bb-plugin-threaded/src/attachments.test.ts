import assert from "node:assert/strict";
import { test } from "node:test";
import { createAttachments, type FileLike } from "./attachments.ts";
import { MAX_SEND_ATTACHMENTS, readSendAttachments, type SendAttachment } from "./shared.ts";

const png = (name = "a.png"): FileLike => ({ name, type: "image/png" });
const done = (name: string): SendAttachment => ({ type: "localImage", path: `uploads/${name}`, name, sizeBytes: 4 });

function setup() {
  const waiting: { file: FileLike; ok: (value: SendAttachment) => void; no: (error: Error) => void }[] = [];
  const dropped: string[] = [];
  const store = createAttachments<FileLike>({
    upload: (_project, file) => new Promise((ok, no) => waiting.push({ file, ok, no })),
    makeUrl: (file) => `blob:${file.name}`,
    dropUrl: (url) => dropped.push(url),
  });
  return { store, waiting, dropped };
}
const tick = () => new Promise((resolve) => setImmediate(resolve));

test("a file is busy until its upload lands, then ready", async () => {
  const { store, waiting } = setup();
  store.add("t", "p", [png()]);
  assert.equal(store.busy("t"), true);
  assert.deepEqual(store.ready("t"), []);
  waiting[0]!.ok(done("a.png"));
  await tick();
  assert.equal(store.busy("t"), false);
  assert.deepEqual(store.ready("t"), [done("a.png")]);
});

test("a send clears what went and keeps a failed file in view", async () => {
  const { store, waiting, dropped } = setup();
  store.add("t", "p", [png("a.png"), png("b.png")]);
  waiting[0]!.ok(done("a.png"));
  waiting[1]!.no(new Error("too big"));
  await tick();
  store.clearSent("t");
  assert.deepEqual(store.list("t").map((item) => [item.name, item.state]), [["b.png", "failed"]]);
  assert.deepEqual(dropped, ["blob:a.png"]);
});

test("a file removed mid-upload stays gone", async () => {
  const { store, waiting, dropped } = setup();
  store.add("t", "p", [png()]);
  store.remove("t", store.list("t")[0]!.key);
  waiting[0]!.ok(done("a.png"));
  await tick();
  assert.deepEqual(store.list("t"), []);
  assert.deepEqual(dropped, ["blob:a.png"]);
});

test("threads keep their own files, up to the limit", () => {
  const { store } = setup();
  const many = Array.from({ length: MAX_SEND_ATTACHMENTS + 2 }, (_, index) => png(`${index}.png`));
  assert.equal(store.add("t", "p", many), 2);
  assert.equal(store.list("t").length, MAX_SEND_ATTACHMENTS);
  assert.equal(store.list("other").length, 0);
  let woke = 0;
  const stop = store.subscribe("other", () => (woke += 1));
  store.remove("t", store.list("t")[0]!.key);
  assert.equal(woke, 0);
  stop();
});

test("only well-formed attachments reach a send", () => {
  assert.deepEqual(readSendAttachments(undefined), []);
  const good = { type: "localFile", path: "uploads/a.txt", name: "a.txt", mimeType: "text/plain", sizeBytes: 3, sourceProjectId: "proj_a" };
  assert.deepEqual(readSendAttachments([{ ...good, hostId: "elsewhere" }]), [good]);
  assert.throws(() => readSendAttachments([{ ...good, type: "image" }]));
  assert.throws(() => readSendAttachments([{ ...good, path: "" }]));
  assert.throws(() => readSendAttachments("nope"));
  assert.throws(() => readSendAttachments(Array(MAX_SEND_ATTACHMENTS + 1).fill(good)));
});
