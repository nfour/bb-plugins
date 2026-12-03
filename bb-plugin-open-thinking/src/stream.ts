/**
 * Puts a growing text into an element and fades the newly arrived words in, so a thought that arrives in bursts
 * reads as streaming. The text only ever grows while a thought streams; any other change (a different thought,
 * a rewritten text) is set whole, with no motion.
 *
 * Each new word is a `span` that runs the stylesheet's fade; its delay is spread over the burst so the words
 * come in left to right, not all at once; of a long burst only the last words (`TAIL_WORDS`, what the box shows) fade.
 * A span older than `KEEP_MS` has done its fade and is turned back into
 * plain text on the next burst, so the element does not collect a span per word of a long thought. There is no
 * timer: the clean-up rides on the next burst.
 */

/** The class the stylesheet fades in. */
export const WORD = "open-thinking-word";
/** The longest a burst's fade is spread over, and the longest gap between two words of it. */
const SPREAD_MS = 700;
const GAP_MS = 18;
/** A span is plain text again this long after it appeared. */
const KEEP_MS = 1200;
/** Only the last words of a burst fade in: the box shows about this many, scrolled to its end, so the rest is out of view. */
const TAIL_WORDS = 48;

export interface Stream {
  /** Shows `text`; `animate` fades in what is new since the last call when `text` extends it. */
  set(text: string, animate: boolean): void;
}

/** The pieces of a burst: runs of non-space (the words) and runs of space between them. */
export function pieces(text: string): string[] {
  return text.match(/\s+|\S+/g) ?? [];
}

/** The delay of the `at`th of `count` words in a burst, in ms. */
export function delayOf(at: number, count: number): number {
  if (count <= 1) return 0;
  return Math.round((at / (count - 1)) * Math.min(SPREAD_MS, (count - 1) * GAP_MS));
}

export function createStream(el: HTMLElement, now: () => number = () => performance.now()): Stream {
  let shown = "";
  let born: { span: HTMLElement; at: number }[] = [];

  const settle = (at: number) => {
    let touched = false;
    born = born.filter((one) => {
      if (at - one.at < KEEP_MS) return true;
      one.span.replaceWith(document.createTextNode(one.span.textContent ?? ""));
      touched = true;
      return false;
    });
    if (touched) el.normalize();
  };

  return {
    set(text, animate) {
      const at = now();
      if (text === shown) return;
      if (!text.startsWith(shown) || shown === "") {
        el.textContent = text;
        born = [];
        shown = text;
        return;
      }
      const added = text.slice(shown.length);
      shown = text;
      settle(at);
      if (!animate) {
        el.append(document.createTextNode(added));
        return;
      }
      const parts = pieces(added);
      const words = parts.filter((part) => /\S/.test(part)).length;
      const faded = Math.min(words, TAIL_WORDS);
      const first = words - faded;
      const make = (text: string, delay: number) => {
        const span = document.createElement("span");
        span.className = WORD;
        span.style.setProperty("--open-thinking-delay", `${delay}ms`);
        span.textContent = text;
        born.push({ span, at });
        return span;
      };
      let seen = 0;
      const frag = document.createDocumentFragment();
      for (const part of parts) {
        const word = /\S/.test(part);
        if (word) seen++;
        frag.append(word && seen > first ? make(part, delayOf(seen - first - 1, faded)) : document.createTextNode(part));
      }
      el.append(frag);
    },
  };
}
