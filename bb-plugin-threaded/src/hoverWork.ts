// What the hover card says about a thread's work: its last reply, changes and pull requests. Pure.
import type { ThreadMessage, ThreadWork, WorkPullRequest } from "./shared";

// Enough for the most lines a message can show.
const REPLY_LENGTH = 1200;
const FULL_LENGTH = 100_000;

const obj = (value: unknown) => (typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {});
const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
const text = (value: unknown) => (typeof value === "string" ? value : "");

/** A reply as one plain paragraph: no code, markup or line breaks, short enough for three lines. */
export function replyPreview(reply: string) {
  const plain = reply
    .replace(/<details[\s\S]*?<\/details>/gi, " ")
    .replace(/```[\s\S]*?(```|$)/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}(#{1,6}\s+|>\s?|[-*+]\s+(\[[ xX]\]\s+)?|\d+[.)]\s+)/gm, "")
    .replace(/^\s*(---+|🟢|🟡|🟠|🔴)\s*$/gm, " ")
    .replace(/(\*\*|__|`|~~)/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length <= REPLY_LENGTH ? plain : `${plain.slice(0, REPLY_LENGTH).trimEnd()}…`;
}

type MessageEvent = { type?: unknown; data?: unknown; createdAt?: unknown; seq?: unknown };

const INTERACTION = "system/interaction/lifecycle";

/** What a waiting interaction asks, in full. */
function askedBy(payload: Record<string, unknown>) {
  if (payload.kind !== "user_question" || !Array.isArray(payload.questions)) return "Waiting for your approval";
  return payload.questions.map((question) => text(obj(question).prompt)).filter(Boolean).join("\n\n") || "Waiting for your answer";
}

/** Its short form: the first question, and how many follow. */
function askedShort(payload: Record<string, unknown>) {
  const questions = payload.kind === "user_question" && Array.isArray(payload.questions) ? payload.questions : [];
  const first = replyPreview(text(obj(questions[0]).prompt));
  if (!first) return askedBy(payload);
  return questions.length > 1 ? `${first} (+${questions.length - 1} more)` : first;
}

/** What the reader gave for one question: the labels picked, and anything typed. */
function answerTo(question: Record<string, unknown>, answers: Record<string, unknown>) {
  const given = obj(answers[text(question.id)]);
  const options = Array.isArray(question.options) ? question.options.map(obj) : [];
  const picked = (Array.isArray(given.selected) ? given.selected : []).map((value) => {
    const label = text(options.find((option) => option.value === value)?.label);
    return label.replace(/\s*\(Recommended\)\s*$/, "");
  });
  return [...picked, text(given.freeText).trim()].filter(Boolean).join(", ");
}

const questionsOf = (payload: Record<string, unknown>) =>
  payload.kind === "user_question" && Array.isArray(payload.questions) ? payload.questions.map(obj) : [];

/** The answers in one line, one per question. */
function answeredShort(interaction: Record<string, unknown>) {
  const answers = obj(obj(interaction.resolution).answers);
  const given = questionsOf(obj(interaction.payload)).map((question) => answerTo(question, answers)).filter(Boolean);
  return replyPreview(given.join(" · ")) || "Answered";
}

/** Each question with its answer, for the full view. */
function answeredFull(interaction: Record<string, unknown>) {
  const answers = obj(obj(interaction.resolution).answers);
  const questions = questionsOf(obj(interaction.payload));
  if (questions.length === 0) return "Answered";
  return questions.map((question) => `**${text(question.prompt)}**\n\n${answerTo(question, answers) || "No answer"}`).join("\n\n");
}

/** What the timeline shows of a request's input: parts meant only for the agent are left out. */
const shownParts = (input: unknown[]) => input.map(obj).filter((part) => part.visibility !== "agent-only");
const spoken = (input: unknown[]) => shownParts(input).map((part) => (part.type === "text" ? text(part.text) : "")).join(" ");
/** bb's own marker at the start of a message another thread, an automation or bb itself sent. */
const withoutMarker = (said: string) => said.replace(/^\s*\[bb (?:message from thread:[^\]]*|automation due:[^\]]*|system)\]\s*/, "");

function attachedLabel(input: unknown[]) {
  const parts = shownParts(input);
  const images = parts.filter((part) => part.type === "localImage").length;
  const others = parts.filter((part) => part.type === "localFile").length;
  const words = [images ? `${images} image${images === 1 ? "" : "s"}` : "", others ? `${others} file${others === 1 ? "" : "s"}` : ""].filter(Boolean);
  return words.length ? words.join(", ") : undefined;
}

/** bb's report about child threads: who finished and how, then what the child said. */
function noticeOf(data: Record<string, unknown>, said: string) {
  const subject = obj(data.systemMessageSubject);
  if (subject.kind === "thread-batch") return { label: `${Number(subject.count) || "Some"} child threads updated`, text: "" };
  if (subject.kind === "thread") {
    const outcome = obj(Array.isArray(subject.outcomes) ? subject.outcomes[0] : null);
    const label = `${text(subject.threadName) || "Child thread"} ${text(outcome.status) || "updated"}`;
    return { label, text: replyPreview(said.replace(/^\s*@thread:\S+\s+\S+?:?\s+/, "")) };
  }
  return { label: "BB", text: replyPreview(said) };
}

function requestOf(data: Record<string, unknown>, at: number | null, seq: number | null): ThreadMessage | null {
  if (!Array.isArray(data.input)) return null;
  const said = withoutMarker(spoken(data.input));
  const attached = attachedLabel(data.input);
  const extra = attached ? { attached } : {};
  if (data.initiator === "agent") {
    const preview = replyPreview(said);
    if (!preview && !attached) return null;
    return { role: "relay", text: preview, ...(text(data.senderThreadId) ? { fromThread: text(data.senderThreadId) } : {}), ...extra, at, seq };
  }
  if (data.originPluginId === "automations") return { role: "notice", label: "Automation", text: replyPreview(said), ...extra, at, seq };
  // What the card's own composer sent is the person's message too, however bb labels a plugin's send.
  if (data.initiator !== "user" && data.originPluginId !== "threaded") {
    const notice = noticeOf(data, said);
    return notice.text || notice.label ? { role: "notice", ...notice, ...extra, at, seq } : null;
  }
  const preview = replyPreview(said);
  return preview || attached ? { role: "user", text: preview, ...extra, at, seq } : null;
}

/** The message an event carries, if any: what a person sent, or what the agent said. */
export function messageOf(event: MessageEvent): ThreadMessage | null {
  const data = obj(event.data);
  const at = typeof event.createdAt === "number" ? event.createdAt : null;
  const seq = typeof event.seq === "number" ? event.seq : null;
  if (event.type === "client/turn/requested") {
    return requestOf(data, at, seq);
  }
  // An error bb is about to retry is not the end of anything.
  if (event.type === "provider/error" || event.type === "system/error") {
    if (data.willRetry) return null;
    return { role: "failed", label: "Error", text: replyPreview(text(data.message)), at, seq };
  }
  if (event.type === "system/thread/interrupted") return { role: "failed", label: "Stopped", text: "", at, seq };
  if (event.type === INTERACTION) {
    const interaction = obj(data.interaction);
    if (interaction.status === "pending") return { role: "question", text: askedShort(obj(interaction.payload)), at, seq };
    if (interaction.status !== "resolved") return null;
    return { role: "answered", text: askedShort(obj(interaction.payload)), answer: answeredShort(interaction), at, seq };
  }
  if (event.type !== "item/completed") return null;
  const item = obj(data.item);
  if (item.type !== "agentMessage") return null;
  const preview = replyPreview(text(item.text));
  return preview ? { role: "agent", text: preview, at, seq } : null;
}

/** The message a moment in the thread belongs to: the newest at or before it. `events` run newest first. */
export function messageSeqAt(events: readonly MessageEvent[], at: number): number | null {
  for (const event of events) {
    if (typeof event.createdAt !== "number" || event.createdAt > at) continue;
    const seq = messageOf(event)?.seq;
    if (typeof seq === "number") return seq;
  }
  return null;
}

/** What is waiting to go, oldest first. One being sent now is left out, as is bb's own retry of a failed turn. */
export function queuedMessagesOf(entries: readonly unknown[]): ThreadMessage[] {
  return entries.flatMap((raw) => {
    const entry = obj(raw);
    const state = text(entry.state);
    if (state === "claimed" || obj(entry.payload).kind === "retry" || !text(entry.id)) return [];
    const content = Array.isArray(entry.content) ? entry.content : [];
    const preview = replyPreview(withoutMarker(spoken(content)));
    const attached = attachedLabel(content);
    if (!preview && !attached) return [];
    const failed = state === "failed_exhausted" || state === "failed_retrying";
    const due = typeof entry.sendAt === "number" ? entry.sendAt : undefined;
    const message: ThreadMessage = {
      role: "queued",
      label: failed ? "Not sent" : due === undefined ? "Queued" : "Scheduled",
      text: preview,
      queuedId: text(entry.id),
      ...(attached ? { attached } : {}),
      ...(due === undefined ? {} : { sendAt: due }),
      at: null,
      seq: null,
    };
    return [message];
  });
}

/** The whole message an event carries, as written, for the full view. */
export function fullTextOf(event: MessageEvent): string | null {
  const data = obj(event.data);
  let said = "";
  if (event.type === INTERACTION) {
    const interaction = obj(data.interaction);
    said = interaction.status === "resolved" ? answeredFull(interaction) : askedBy(obj(interaction.payload));
  }
  else if (event.type === "client/turn/requested" && Array.isArray(data.input)) said = withoutMarker(shownParts(data.input).filter((part) => part.type === "text").map((part) => text(part.text)).join("\n\n"));
  else if (event.type === "provider/error" || event.type === "system/error") said = [text(data.message), text(data.detail)].filter(Boolean).join("\n\n");
  else if (event.type === "item/completed" && obj(data.item).type === "agentMessage") said = text(obj(data.item).text);
  if (!said.trim()) return null;
  return said.length <= FULL_LENGTH ? said : `${said.slice(0, FULL_LENGTH)}…`;
}

/**
 * Adds a page of events, read newest first, to `found` until it holds `limit` messages. An interaction logs each change
 * of state, so only its newest event counts; `asked` carries which were seen across pages.
 */
export function collectMessages(found: ThreadMessage[], events: readonly MessageEvent[], limit: number, asked = new Set<string>()) {
  for (const event of events) {
    if (found.length >= limit) break;
    if (event.type === INTERACTION) {
      const id = text(obj(obj(event.data).interaction).id);
      if (!id || asked.has(id)) continue;
      asked.add(id);
    }
    const message = messageOf(event);
    if (!message) continue;
    // One failure can be logged by the provider and by bb.
    const newer = found[found.length - 1];
    if (message.role === "failed" && newer?.role === "failed" && newer.text === message.text) continue;
    found.push(message);
  }
  return found;
}

type Member = { id: string; parentThreadId: string | null; isArchived?: boolean; environment?: { id: string | null } | null };

/** The environments of a thread and everything under it, its own first, nearest next. */
export function familyEnvironments<T extends Member>(threads: Iterable<T>, thread: T, limit: number) {
  const children = new Map<string, T[]>();
  for (const other of threads) {
    if (other.isArchived || !other.parentThreadId) continue;
    const list = children.get(other.parentThreadId);
    if (list) list.push(other);
    else children.set(other.parentThreadId, [other]);
  }
  const found = new Set<string>();
  const seen = new Set<string>();
  const queue = [thread];
  for (let index = 0; index < queue.length && found.size < limit; index += 1) {
    const at = queue[index]!;
    if (seen.has(at.id)) continue;
    seen.add(at.id);
    if (at.environment?.id) found.add(at.environment.id);
    queue.push(...(children.get(at.id) ?? []));
  }
  return [...found];
}

function readPr(value: unknown): Omit<WorkPullRequest, "environmentId" | "files" | "insertions" | "deletions"> | null {
  const row = obj(value);
  if (row.outcome !== "available") return null;
  const pr = obj(row.pullRequest);
  const state = pr.state;
  if (state !== "draft" && state !== "open" && state !== "merged" && state !== "closed") return null;
  if (typeof pr.number !== "number" || typeof pr.url !== "string" || !/^https:\/\//.test(pr.url)) return null;
  const checks = obj(pr.checks);
  return {
    number: pr.number,
    title: text(pr.title),
    state,
    url: pr.url,
    checks: text(checks.state) || "unknown",
    checksPassed: count(checks.passedCount),
    checksFailed: count(checks.failedCount),
    checksTotal: count(checks.totalCount),
    review: text(obj(pr.review).state) || "none",
  };
}

/** Joins bb's git and pull request rows. `environmentIds[0]` is the thread's own environment. */
export function readWork(environmentIds: readonly string[], git: Record<string, unknown>, pulls: Record<string, unknown>, ownEnvironment: string | null): ThreadWork {
  const workspace = (id: string) => {
    const row = obj(git[id]);
    return row.outcome === "available" ? obj(row.workspace) : null;
  };
  const tree = ownEnvironment ? obj(workspace(ownEnvironment)?.workingTree) : {};
  const files = count(tree.fileCount);
  const seen = new Set<number>();
  const prs: WorkPullRequest[] = [];
  for (const environmentId of environmentIds) {
    const pr = readPr(pulls[environmentId]);
    if (!pr || seen.has(pr.number)) continue;
    seen.add(pr.number);
    const base = obj(workspace(environmentId)?.mergeBase);
    prs.push({ ...pr, environmentId, files: count(base.fileCount), insertions: count(base.insertions), deletions: count(base.deletions) });
  }
  return {
    changes: files > 0 ? { files, insertions: count(tree.insertions), deletions: count(tree.deletions) } : null,
    prs,
  };
}

const REVIEWS: Record<string, string> = { approved: "Approved", changes_requested: "Changes", review_required: "Review", review_requested: "Review" };
export const reviewWord = (review: string) => REVIEWS[review] ?? "";

const STATES: Record<WorkPullRequest["state"], string> = { draft: "Draft", open: "Open", merged: "Merged", closed: "Closed" };
export const prStateWord = (state: WorkPullRequest["state"]) => STATES[state];

/** Checks in a few characters; nothing when a pull request has none. */
export function checksWord(pr: Pick<WorkPullRequest, "checks" | "checksPassed" | "checksFailed" | "checksTotal">) {
  if (pr.checksTotal === 0 || pr.checks === "no_checks" || pr.checks === "unknown") return "";
  if (pr.checks === "failing") return `✕ ${pr.checksFailed}/${pr.checksTotal}`;
  if (pr.checks === "pending") return `… ${pr.checksPassed}/${pr.checksTotal}`;
  return `✓ ${pr.checksPassed}/${pr.checksTotal}`;
}
