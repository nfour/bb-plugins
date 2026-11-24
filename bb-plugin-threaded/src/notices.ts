// The notification history. BB broadcasts a notification and keeps nothing, so Threaded records each one it hears. Pure.
// Saved in chunks because one saved value is limited to 256 KB; only the chunks being looked at are read.

export const NOTICES_CHANNEL = "threaded-notices";
export const NOTICE_CHUNK = 100;
export const MAX_NOTICE_TITLE = 160;
export const MAX_NOTICE_BODY = 1000;

export type Notice = { id: string; at: number; title: string; body: string; threadId: string | null };
/** `chunk` is the one being written, `total` every notice ever kept, `unseen` those since the box was last opened. */
export type NoticeHead = { chunk: number; total: number; unseen: number };
export type NoticeChange = { kind: "new"; notice: Notice; head: NoticeHead } | { kind: "seen"; head: NoticeHead };

export const EMPTY_HEAD: NoticeHead = { chunk: 0, total: 0, unseen: 0 };

const count = (value: unknown) => (typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : 0);

export function readNoticeHead(value: unknown): NoticeHead {
  if (typeof value !== "object" || value === null) return EMPTY_HEAD;
  const { chunk, total, unseen } = value as Record<string, unknown>;
  return { chunk: count(chunk), total: count(total), unseen: count(unseen) };
}

function readNotice(value: unknown): Notice | null {
  if (typeof value !== "object" || value === null) return null;
  const { id, at, title, body, threadId } = value as Record<string, unknown>;
  if (typeof id !== "string" || typeof at !== "number" || typeof title !== "string" || typeof body !== "string") return null;
  if (threadId !== null && typeof threadId !== "string") return null;
  return { id, at, title, body, threadId };
}

export const readNoticeChunk = (value: unknown): Notice[] => (Array.isArray(value) ? value.map(readNotice).filter((item) => item !== null) : []);

const cut = (text: string, most: number) => (text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text);

export const cleanNotice = (notice: Notice): Notice => ({ ...notice, title: cut(notice.title.trim(), MAX_NOTICE_TITLE), body: cut(notice.body.trim(), MAX_NOTICE_BODY) });

/** A notification from BB's socket message, whichever plugin asked BB to send it; null for anything else. */
export function readNoticeSignal(raw: string, now: number): Notice | null {
  if (!raw.includes('"plugin-signal"') || !raw.includes('"push-notifications"')) return null;
  let message: unknown;
  try {
    message = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof message !== "object" || message === null) return null;
  const { type, pluginId, channel, payload } = message as Record<string, unknown>;
  if (type !== "plugin-signal" || pluginId !== "push-notifications" || channel !== "notification") return null;
  if (typeof payload !== "object" || payload === null) return null;
  const { id, title, body, threadId } = payload as Record<string, unknown>;
  if (typeof id !== "string" || typeof title !== "string") return null;
  return cleanNotice({ id, at: now, title, body: typeof body === "string" ? body : "", threadId: typeof threadId === "string" ? threadId : null });
}

/** The head and chunk after adding one; a full chunk starts the next. */
export function addNotice(head: NoticeHead, chunk: readonly Notice[], notice: Notice) {
  const full = chunk.length >= NOTICE_CHUNK;
  return {
    head: { chunk: full ? head.chunk + 1 : head.chunk, total: head.total + 1, unseen: head.unseen + 1 },
    chunk: full ? [cleanNotice(notice)] : [...chunk, cleanNotice(notice)],
  };
}

/** Which chunk holds a position counted from the newest (0), and where in that chunk. Chunks before the last are full. */
export function noticeAt(head: NoticeHead, position: number) {
  const inLast = head.total - head.chunk * NOTICE_CHUNK;
  if (position < 0 || position >= head.total) return null;
  if (position < inLast) return { chunk: head.chunk, index: inLast - 1 - position };
  const past = position - inLast;
  return { chunk: head.chunk - 1 - Math.floor(past / NOTICE_CHUNK), index: NOTICE_CHUNK - 1 - (past % NOTICE_CHUNK) };
}

/** A notification's text for a one-line row: markdown marks removed, all on one line. The tooltip keeps the formatting. */
export function plainNotice(text: string): string {
  return text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}(?:#{1,6}\s+|>\s?|[-*+]\s+)/gm, "")
    .replace(/(\*\*|__|~~|`)/g, "")
    .replace(/(^|[\s(])\*([^*\n]+)\*/g, "$1$2")
    .replace(/\s+/g, " ")
    .trim();
}
