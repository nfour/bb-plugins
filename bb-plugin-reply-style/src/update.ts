// The "new version" of the reply format, as chats learn of it. Pure: server.ts holds the storage.
//
// `announce` raises the version. The version goes into each agent's environment, and a changed
// value is what makes BB rebuild that thread's session before its next turn, so the session rereads
// the instructions. Version 0 contributes nothing, so installing this restarts no chat.

export const VERSION_ENV = "REPLY_STYLE_UPDATE";

export const NOTICE = "Replystyle updated: use the format in these instructions, even where earlier replies differ.";

// The providers whose session BB rebuilds when contributed environment changes. Codex ignores it.
export const PROVIDERS = ["claude-code", "pi", "acp-opencode", "acp-omp", "acp-grok", "acp-hermes-agent", "acp-cursor"];

export type UpdateState = { version: number; told: string[] };

export const EMPTY: UpdateState = { version: 0, told: [] };

export function readState(value: unknown): UpdateState {
  if (typeof value !== "object" || value === null) return EMPTY;
  const { version, told } = value as Record<string, unknown>;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 0) return EMPTY;
  return { version, told: Array.isArray(told) ? told.filter((t): t is string => typeof t === "string") : [] };
}

/** A new version: nobody has been told yet. */
export function announce(state: UpdateState): UpdateState {
  return { version: state.version + 1, told: [] };
}

/** The notice for this thread's next session, and the state after giving it. */
export function noticeFor(state: UpdateState, threadId: string): { notice: string | null; next: UpdateState } {
  if (state.version === 0 || state.told.includes(threadId)) return { notice: null, next: state };
  return { notice: NOTICE, next: markTold(state, threadId) };
}

/** A thread that needs no notice: it was created on this version, or has had it. */
export function markTold(state: UpdateState, threadId: string): UpdateState {
  if (state.version === 0 || state.told.includes(threadId)) return state;
  return { ...state, told: [...state.told, threadId] };
}

export function envFor(state: UpdateState): { name: string; value: string; reason: string }[] {
  if (state.version === 0) return [];
  return [{ name: VERSION_ENV, value: String(state.version), reason: "Rebuild the agent session after a Reply Style update" }];
}
