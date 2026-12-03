// When usage is read. Plain timers and listeners, no React, so it is tested with mock.timers (refresh.test.ts).
//
// Each read asks the built-in for the picked machine's providers, which it fetches again only when its copy is older
// than `maxAgeMs`. Nothing runs while the page is in a background tab: a signal or a reset that comes then is read
// once, when the page is in view again.

/** Matches the built-in's own content script: one read per half hour while the page is in view. */
export const SLOW_MS = 30 * 60_000;
/** Coming back after this long away reads again (the built-in's own figure); also how old the first read may be. */
export const AWAY_MS = 5 * 60_000;
/** How old a cached answer may be after a turn finished or a window reset. */
export const FRESH_MS = 60_000;
/** A reset is read this long after it passes, so the provider has rolled the window over. */
export const RESET_LAG_MS = 5_000;
/** After a failed read, the next tries wait this long; then the half-hourly read takes over. */
export const RETRY_MS = [15_000, 60_000, 5 * 60_000] as const;

/** setTimeout's ceiling (about 24 days); a later reset is met by the half-hourly read first. */
const MAX_DELAY_MS = 2 ** 31 - 1;

/** Whether the page is in a background tab. The state's name is spelled in two pieces: the build would read the bare word as a CSS class. */
export const pageAway = (): boolean => document.visibilityState === `hid${""}den`;

export interface Deps {
  /** Reads usage, accepting a cached answer up to `maxAgeMs` old; resolves to the next reset time (ms) or null. */
  read(maxAgeMs: number): Promise<number | null>;
  /** The page is in a background tab (or minimised). */
  away(): boolean;
  now(): number;
}

export class Refresher {
  private readonly deps: Deps;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private resetTimer: ReturnType<typeof setTimeout> | null = null;
  private awaySince: number | null = null;
  /** A turn finished or a reset passed while away: read on the way back. */
  private owed = false;
  private stopped = false;
  private reading = false;
  /** The freshest read asked for while one was in flight. */
  private again: number | null = null;
  /** When the last read was made, so the half-hourly read keeps its pace across short absences. */
  private lastReadAt = 0;
  private lastReset: number | null = null;
  private failures = 0;

  constructor(deps: Deps) {
    this.deps = deps;
  }

  start(): void {
    if (this.deps.away()) {
      this.awaySince = this.deps.now();
      this.owed = true;
      return;
    }
    this.read(AWAY_MS);
  }

  stop(): void {
    this.stopped = true;
    this.clear();
  }

  /** Usage may have moved (a turn finished, the connection came back, BB's card opened): read, or owe a read. */
  stale(maxAgeMs: number = FRESH_MS): void {
    if (this.stopped) return;
    if (this.deps.away()) this.owed = true;
    else this.read(maxAgeMs);
  }

  visibility(): void {
    if (this.stopped) return;
    if (this.deps.away()) {
      this.awaySince ??= this.deps.now();
      this.clear();
      return;
    }
    const away = this.awaySince === null ? 0 : this.deps.now() - this.awaySince;
    this.awaySince = null;
    if (this.reading) return;
    if (this.owed) this.read(FRESH_MS);
    else if (away >= AWAY_MS) this.read(AWAY_MS);
    else this.schedule(this.lastReadAt + this.nextDelay() - this.deps.now());
  }

  private clear(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    if (this.resetTimer !== null) clearTimeout(this.resetTimer);
    this.timer = null;
    this.resetTimer = null;
  }

  /** The wait before the next timed read: a retry after failures, else the half hour. */
  private nextDelay(): number {
    return this.failures === 0 ? SLOW_MS : RETRY_MS[Math.min(this.failures, RETRY_MS.length) - 1]!;
  }

  private read(maxAgeMs: number): void {
    if (this.stopped) return;
    this.owed = false;
    if (this.reading) {
      // One read at a time; the freshest ask is made once the current one is back.
      this.again = this.again === null ? maxAgeMs : Math.min(this.again, maxAgeMs);
      return;
    }
    this.clear();
    this.reading = true;
    this.lastReadAt = this.deps.now();
    this.deps.read(maxAgeMs).then(
      (reset) => this.done(reset, true),
      () => this.done(this.lastReset, false),
    );
  }

  private done(reset: number | null, ok: boolean): void {
    this.reading = false;
    if (this.stopped) return;
    this.lastReset = reset;
    this.failures = ok ? 0 : this.failures + 1;
    const again = this.again;
    this.again = null;
    if (this.deps.away()) {
      if (again !== null) this.owed = true;
      return;
    }
    if (again !== null) this.read(again);
    else this.schedule(this.nextDelay());
  }

  private schedule(delay: number): void {
    this.clear();
    this.timer = setTimeout(() => this.read(this.failures > 0 ? FRESH_MS : SLOW_MS), Math.max(0, delay));
    const reset = this.lastReset;
    if (reset !== null) {
      this.resetTimer = setTimeout(() => this.stale(), Math.min(MAX_DELAY_MS, Math.max(0, reset - this.deps.now()) + RESET_LAG_MS));
    }
  }
}
