// The files waiting in each card's composer. Kept per thread outside React, so a hover card can close and reopen
// while an upload is still going. Pure apart from what is passed in.
import { MAX_SEND_ATTACHMENTS, type SendAttachment } from "./shared.ts";

export type Attached = {
  key: string;
  name: string;
  isImage: boolean;
  /** A local address for the thumbnail. */
  url: string | null;
  state: "uploading" | "ready" | "failed";
  uploaded: SendAttachment | null;
};

export type FileLike = { name: string; type: string };

type Parts<F extends FileLike> = {
  upload: (projectId: string, file: F) => Promise<SendAttachment>;
  makeUrl: (file: F) => string | null;
  dropUrl: (url: string) => void;
};

const NONE: readonly Attached[] = [];

export function createAttachments<F extends FileLike>({ upload, makeUrl, dropUrl }: Parts<F>) {
  const lists = new Map<string, readonly Attached[]>();
  const listeners = new Map<string, Set<() => void>>();
  let next = 0;

  const list = (id: string) => lists.get(id) ?? NONE;
  const write = (id: string, value: readonly Attached[]) => {
    if (value.length) lists.set(id, value);
    else lists.delete(id);
    listeners.get(id)?.forEach((listener) => listener());
  };
  const change = (id: string, key: string, patch: Partial<Attached>) => {
    const current = list(id);
    if (current.some((item) => item.key === key)) write(id, current.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  };
  const release = (item: Attached) => {
    if (item.url) dropUrl(item.url);
  };

  return {
    list,
    subscribe(id: string, listener: () => void) {
      const set = listeners.get(id) ?? new Set();
      listeners.set(id, set);
      set.add(listener);
      return () => {
        set.delete(listener);
        if (set.size === 0) listeners.delete(id);
      };
    },
    /** Starts uploading; returns how many files did not fit. */
    add(id: string, projectId: string, files: readonly F[]) {
      const room = Math.max(0, MAX_SEND_ATTACHMENTS - list(id).length);
      const taken = files.slice(0, room);
      if (taken.length === 0) return files.length;
      const added = taken.map((file) => {
        const isImage = file.type.startsWith("image/");
        const item: Attached = { key: `file-${(next += 1)}`, name: file.name || "Pasted file", isImage, url: isImage ? makeUrl(file) : null, state: "uploading", uploaded: null };
        return { file, item };
      });
      write(id, [...list(id), ...added.map(({ item }) => item)]);
      for (const { file, item } of added) {
        upload(projectId, file).then(
          (uploaded) => change(id, item.key, { state: "ready", uploaded }),
          () => change(id, item.key, { state: "failed" }),
        );
      }
      return files.length - taken.length;
    },
    remove(id: string, key: string) {
      const current = list(id);
      const item = current.find((entry) => entry.key === key);
      if (!item) return;
      release(item);
      write(id, current.filter((entry) => entry !== item));
    },
    ready: (id: string) => list(id).flatMap((item) => (item.state === "ready" && item.uploaded ? [item.uploaded] : [])),
    busy: (id: string) => list(id).some((item) => item.state === "uploading"),
    /** After a send: what went is gone, a failed file stays so the reader sees it did not go. */
    clearSent(id: string) {
      const current = list(id);
      current.filter((item) => item.state === "ready").forEach(release);
      write(id, current.filter((item) => item.state !== "ready"));
    },
  };
}
