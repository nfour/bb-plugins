/**
 * The rules, with no page and no SDK in them: which thought the thinking box shows from a timeline page, when a
 * signal can change it, and how its timing and scroll position are read.
 */

/** The thread statuses in which a turn is still going or about to. */
const WORKING = new Set(["active", "starting", "stopping", "pending"]);

export function isWorking(status: string): boolean {
  return WORKING.has(status);
}

/** The thread a row id starts with. */
export function threadOf(id: string): string | null {
  const at = id.indexOf(":");
  return at > 0 ? id.slice(0, at) : null;
}

/** Within `slack` pixels of the end of a scrolling box. */
export function atEnd(box: { scrollTop: number; clientHeight: number; scrollHeight: number }, slack = 4): boolean {
  return box.scrollHeight - box.scrollTop - box.clientHeight <= slack;
}

/** The part of a timeline row the thinking box reads. */
export interface PageRow {
  id: string;
  kind: string;
  operationKind?: string;
  /** Work rows: what kind (`question`, `approval`, `form`, `command`, ...), and where a question or approval stands. */
  workKind?: string;
  lifecycle?: string | null;
  approvalStatus?: string | null;
  status?: string | null;
  turnId?: string | null;
  detail?: string | null;
  /** Milliseconds since the epoch, as the thread's data gives them. */
  startedAt?: number | null;
  completedAt?: number | null;
}

/** The part of a timeline page the thinking box reads. */
export interface Page {
  rows: readonly PageRow[];
  activeThinking: { id: string; text: string; startedAt?: number | null } | null;
}

/** The thought the thinking box shows: its id, its text and when it began and ended (`null` end: still streaming). */
export interface Thought {
  key: string;
  text: string;
  startedAt: number | null;
  endedAt: number | null;
}

/**
 * Whether a row is an interaction the agent is waiting on: a question, an approval or a form not yet answered, or a
 * command or tool call waiting for approval. While one is open the thread is "working" but the reader's attention
 * belongs to it, and BB shows its own "Waiting for ..." row in the box's place.
 */
export function isPendingInteraction(row: PageRow): boolean {
  if (row.kind !== "work") return false;
  if (row.approvalStatus === "waiting_for_approval") return true;
  if (row.workKind !== "question" && row.workKind !== "approval" && row.workKind !== "form") return false;
  return row.lifecycle === "pending" || (row.lifecycle == null && row.status === "pending");
}

/**
 * The newest thought of the turn that is working: the one streaming now (`activeThinking`) when it has text yet,
 * otherwise the last thinking row of the newest turn that has any text. A thought of an earlier turn is not
 * shown, so a new turn does not start with the last one's reasoning. `null` when there is none, and while the
 * newest turn waits on a question or an approval (a row of an older turn that never closed does not count).
 */
export function latestThought(page: Page): Thought | null {
  let turn: string | null = null;
  for (let at = page.rows.length - 1; at >= 0 && turn === null; at--) turn = page.rows[at].turnId ?? null;
  if (page.rows.some((row) => isPendingInteraction(row) && (row.turnId ?? turn) === turn)) return null;
  const live = page.activeThinking;
  const streaming = live?.text.trim();
  if (live && streaming) return { key: live.id, text: streaming, startedAt: live.startedAt ?? null, endedAt: null };
  let newest: string | null = null;
  for (let at = page.rows.length - 1; at >= 0 && newest === null; at--) newest = page.rows[at].turnId ?? null;
  if (newest === null) return null;
  for (let at = page.rows.length - 1; at >= 0; at--) {
    const row = page.rows[at];
    if (row.kind !== "system" || row.operationKind !== "reasoning" || row.turnId !== newest) continue;
    const text = row.detail?.trim();
    if (text) return { key: row.id, text, startedAt: row.startedAt ?? null, endedAt: row.completedAt ?? null };
  }
  return null;
}

/** Whether a thread signal can have changed the newest thought: a status change, a rewrite, or an event about reasoning, items or turns. */
export function mayChangeThought(changes: readonly string[], eventTypes: readonly string[] | undefined): boolean {
  if (changes.includes("status-changed") || changes.includes("interactions-changed") || changes.includes("history-rewritten") || changes.includes("history-compacted")) return true;
  if (!changes.includes("events-appended")) return false;
  if (eventTypes === undefined) return true;
  return eventTypes.some(
    (type) =>
      type.startsWith("item/reasoning") ||
      type === "item/completed" ||
      type.startsWith("turn/") ||
      type.startsWith("client/turn") ||
      // A question or an approval opening or closing.
      /^system\/(userQuestion|permissionGrant|interaction)\//.test(type),
  );
}

/** A span of time as the box shows it: `<1s`, `42s`, `3m 05s`, `1h 02m`. */
export function formatSpan(ms: number): string {
  const secs = Math.floor(Math.max(0, ms) / 1000);
  if (secs < 1) return "<1s";
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m ${String(secs % 60).padStart(2, "0")}s`;
  return `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, "0")}m`;
}

/**
 * The box's timing line as two parts: how long the thought took (`for 5s`) and, once it is over, how long ago it
 * began (`40s ago`). While the thought is streaming `ago` is `null`: the span is the time so far. Both are empty
 * when the thread gave no start time.
 */
export function timingParts(thought: Pick<Thought, "startedAt" | "endedAt">, now: number): { span: string; ago: string | null } | null {
  if (thought.startedAt === null) return null;
  if (thought.endedAt === null) return { span: formatSpan(now - thought.startedAt), ago: null };
  return { span: formatSpan(thought.endedAt - thought.startedAt), ago: `${formatSpan(now - thought.startedAt)} ago` };
}
