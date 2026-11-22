// Reads a provider limit out of a thread's events, and picks when to continue. Pure.

export type LimitEvent = {
  seq: number;
  type: string;
  createdAt: number;
  data?: {
    status?: unknown;
    message?: unknown;
    detail?: unknown;
    willRetry?: unknown;
    errorInfo?: { category?: unknown } | null;
    rateLimits?: { windows?: readonly { status?: unknown; resetsAtMs?: unknown }[] };
  };
};

export const LIMIT_EVENT_TYPES = ["provider/error", "system/error", "provider/rateLimits/updated", "turn/started", "turn/completed"] as const;

const LIMIT_WORDS = /rate[_ -]?limit|(?:session|usage) limit|usage cap/i;
const RESET_AT = /resets?\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)\s*\(([^)]+)\)/i;

const wallClock = (at: number, timeZone: string) => {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }).formatToParts(at);
  const part = (type: string) => Number(parts.find((item) => item.type === type)?.value);
  return { year: part("year"), month: part("month"), day: part("day"), hour: part("hour"), minute: part("minute"), second: part("second") };
};

/** The first moment after `after` that a clock in `timeZone` reads hour:minute. A time skipped by a clock change moves to the next day. */
export function nextWallClock(hour: number, minute: number, timeZone: string, after: number): number | null {
  try {
    const today = wallClock(after, timeZone);
    for (let offset = 0; offset < 4; offset += 1) {
      const wanted = Date.UTC(today.year, today.month - 1, today.day + offset, hour, minute);
      const seen = wallClock(wanted, timeZone);
      const shift = Date.UTC(seen.year, seen.month - 1, seen.day, seen.hour, seen.minute, seen.second) - wanted;
      const candidate = wanted - shift;
      const check = wallClock(candidate, timeZone);
      if (check.hour === hour && check.minute === minute && candidate > after) return candidate;
    }
  } catch {
    // An unknown time zone in the message: no reset time.
  }
  return null;
}

function resetInMessage(message: string, createdAt: number): number | null {
  const match = RESET_AT.exec(message);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2] ?? 0);
  if (hour < 1 || hour > 12 || minute > 59) return null;
  return nextWallClock((hour % 12) + (match[3]!.toLowerCase() === "pm" ? 12 : 0), minute, match[4]!, createdAt);
}

/** Only the latest failed turn can be stopped by a limit. */
export function limitFromEvents(events: readonly LimitEvent[]): { message: string; resetsAt: number | null } | null {
  let failure: LimitEvent | undefined;
  let windows: LimitEvent | undefined;
  for (const event of [...events].sort((a, b) => b.seq - a.seq)) {
    if (event.type === "turn/started") break;
    if (event.type === "turn/completed" && event.data?.status !== "failed") break;
    if (event.type === "provider/rateLimits/updated") windows ??= event;
    if (event.type !== "provider/error" && event.type !== "system/error") continue;
    if (event.type === "provider/error" && event.data?.willRetry) continue;
    if (!failure || (failure.type === "system/error" && event.type === "provider/error")) failure = event;
  }
  if (!failure) return null;
  const detail = failure.type === "provider/error" ? failure.data?.detail : null;
  const message = [failure.data?.message, detail].filter((text): text is string => typeof text === "string" && text !== "").join(": ");
  const category = failure.type === "provider/error" ? failure.data?.errorInfo?.category : undefined;
  const isLimit = category === "rate-limit" || category === "budget-exceeded" || ((!category || category === "unknown" || category === "internal") && LIMIT_WORDS.test(message));
  if (!isLimit) return null;
  const blocked = (windows?.data?.rateLimits?.windows ?? []).filter((window) => window.status === "blocked");
  const times = blocked.map((window) => window.resetsAtMs).filter((time): time is number => typeof time === "number");
  const resetsAt = blocked.length > 0 && times.length === blocked.length ? Math.max(...times) : resetInMessage(message, failure.createdAt);
  return { message, resetsAt };
}

/** Half a minute after the reset, so the first message is not refused again. */
export const continueTime = (resetsAt: number, now: number): number => Math.max(now + 1000, resetsAt + 30_000);
