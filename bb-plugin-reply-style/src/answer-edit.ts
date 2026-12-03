// Click To Answer: what a click on a Needs you option does to the draft. Pure; src/Answers.tsx is the page side.
//
// Each answer is its own line with its context, `1.2 Commit: Only the guide-line fix`, because a click
// can come from an older reply and the number alone would not say which question it meant. A question
// holds one answer, so another option replaces it and the same option again takes it back.

export type Picked = { question: number; option: number; title: string; label: string };

const ANSWER_LINE = /^\d+\.\d+ .+: .+$/;
const LONGEST = 80;

/** One line of a question or option as an answer shows it: no star, no cost after the dash, no end mark. */
export function cleanLabel(raw: string): string {
  const text = raw.replace(/⭐/g, " ").replace(/\s+/g, " ").trim().split(" — ")[0].replace(/[?:]+$/, "").trim();
  return text.length > LONGEST ? `${text.slice(0, LONGEST - 1).trimEnd()}…` : text;
}

export function answerLine(p: Picked): string {
  return `${p.question}.${p.option} ${p.title}: ${p.label}`;
}

function sameQuestion(line: string, p: Picked): boolean {
  const m = /^(\d+)\.\d+ (.*)$/.exec(line);
  return m !== null && Number(m[1]) === p.question && m[2].startsWith(`${p.title}: `);
}

/** The draft after a click on this option. */
export function toggleAnswer(text: string, p: Picked): string {
  const line = answerLine(p);
  const lines = text.split("\n");
  const at = lines.findIndex((l) => sameQuestion(l, p));
  if (at >= 0) {
    if (lines[at] === line) lines.splice(at, 1);
    else lines[at] = line;
    return lines.join("\n").replace(/^\n+/, "").trimEnd();
  }
  const before = text.trimEnd();
  if (!before) return line;
  return ANSWER_LINE.test(before.split("\n").pop() ?? "") ? `${before}\n${line}` : `${before}\n\n${line}`;
}

/** An open line in full: only the star and extra spaces go. */
export function plainLine(raw: string): string {
  return raw.replace(/⭐/g, " ").replace(/\s+/g, " ").trim();
}

/** The draft after a click on an open line: on its own line with room to write under it, or taken back. */
export function toggleLine(text: string, line: string): string {
  const lines = text.split("\n");
  const at = lines.indexOf(line);
  if (at >= 0) {
    const blankAfter = lines[at + 1] === "";
    lines.splice(at, blankAfter ? 2 : 1);
    return lines.join("\n").replace(/^\n+/, "").trimEnd();
  }
  const before = text.trimEnd();
  return before ? `${before}\n\n${line}\n` : `${line}\n`;
}

/** Moves mention ranges across an edit, or null when the edit touches one, so a pill is never damaged. */
export function moveMentions<M extends { from: number; to: number }>(mentions: readonly M[], before: string, after: string): M[] | null {
  let head = 0;
  const shortest = Math.min(before.length, after.length);
  while (head < shortest && before[head] === after[head]) head++;
  let tail = 0;
  while (tail < shortest - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  const editEnd = before.length - tail;
  const shift = after.length - before.length;
  const out: M[] = [];
  for (const m of mentions) {
    if (m.to <= head) out.push(m);
    else if (m.from >= editEnd) out.push({ ...m, from: m.from + shift, to: m.to + shift });
    else return null;
  }
  return out;
}
