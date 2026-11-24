// Small Caps drawn by hand. A browser fakes them by shrinking capitals, which thins their strokes along with them,
// so the small letters get their own run that the stylesheet makes heavier by the same ratio.

/** The text cut into runs; `small` runs are the ones written in small letters. */
export function smallCapsRuns(text: string) {
  const runs: { text: string; small: boolean }[] = [];
  for (const part of text.split(/(\p{Ll}+)/u)) if (part) runs.push({ text: part, small: /^\p{Ll}/u.test(part) });
  return runs;
}
