// Click To Answer: what a click on a Needs you option does to the draft. Pure; src/Answers.tsx is the page side.
//
// Answers live on one line of paths, `1.2 2.1`, the shape the user types. A question holds one
// answer, so another option replaces it and the same option again takes it back.

const ANSWER_LINE = /^\s*\d+\.\d+(?:[\s,]+\d+\.\d+)*\s*$/;

function parse(line: string): Map<number, number> {
  const out = new Map<number, number>();
  for (const [, q, o] of line.matchAll(/(\d+)\.(\d+)/g)) out.set(Number(q), Number(o));
  return out;
}

function render(answers: Map<number, number>): string {
  return [...answers].sort(([a], [b]) => a - b).map(([q, o]) => `${q}.${o}`).join(" ");
}

/** The draft after a click on option `option` of question `question`. */
export function toggleAnswer(text: string, question: number, option: number): string {
  const lines = text.split("\n");
  let end = lines.length - 1;
  while (end >= 0 && !ANSWER_LINE.test(lines[end])) end--;
  if (end < 0) {
    const line = `${question}.${option}`;
    const before = text.trimEnd();
    return before ? `${before}\n\n${line}` : line;
  }
  let start = end;
  while (start > 0 && ANSWER_LINE.test(lines[start - 1])) start--;
  const answers = parse(lines.slice(start, end + 1).join(" "));
  if (answers.get(question) === option) answers.delete(question);
  else answers.set(question, option);
  if (answers.size > 0) {
    lines.splice(start, end - start + 1, render(answers));
    return lines.join("\n");
  }
  lines.splice(start, end - start + 1);
  return lines.join("\n").trimEnd();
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
