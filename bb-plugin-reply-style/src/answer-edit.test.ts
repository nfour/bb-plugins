import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanLabel, moveMentions, plainLine, toggleAnswer, toggleLine, type Picked } from "./answer-edit.ts";

const pick = (question: number, option: number, title = "Commit", label = `Option ${option}`): Picked => ({ question, option, title, label });

test("an answer carries its question and option", () => {
  assert.equal(toggleAnswer("", pick(1, 2, "Commit", "Only the fix")), "1.2 Commit: Only the fix");
});

test("answers to different questions take a line each", () => {
  assert.equal(toggleAnswer("1.1 Commit: Option 1", pick(2, 1, "Scope")), "1.1 Commit: Option 1\n2.1 Scope: Option 1");
});

test("another option replaces the question's answer", () => {
  assert.equal(toggleAnswer("1.1 Commit: Option 1\n2.1 Scope: Yes", pick(1, 2)), "1.2 Commit: Option 2\n2.1 Scope: Yes");
});

test("the same option takes it back", () => {
  assert.equal(toggleAnswer("1.1 Commit: Option 1", pick(1, 1)), "");
  assert.equal(toggleAnswer("my note\n\n1.1 Commit: Option 1", pick(1, 1)), "my note");
});

test("the same number in an older reply is a different question", () => {
  assert.equal(toggleAnswer("1.1 Commit: Option 1", pick(1, 2, "Theme", "Dark")), "1.1 Commit: Option 1\n1.2 Theme: Dark");
});

test("what the user wrote stays", () => {
  assert.equal(toggleAnswer("use the second one", pick(1, 2)), "use the second one\n\n1.2 Commit: Option 2");
  assert.equal(toggleAnswer("needs node 1.2 first", pick(1, 1)), "needs node 1.2 first\n\n1.1 Commit: Option 1");
});

test("labels lose the star, the cost and the end mark", () => {
  assert.equal(cleanLabel("\u00a0Yes, ship it — costs a rebuild ⭐"), "Yes, ship it");
  assert.equal(cleanLabel("  Which theme?  "), "Which theme");
  assert.equal(cleanLabel("x".repeat(100)).length, 80);
});

test("mentions move with the edit", () => {
  const before = "see file";
  const after = toggleAnswer(before, pick(1, 1));
  assert.deepEqual(moveMentions([{ from: 4, to: 8 }], before, after), [{ from: 4, to: 8 }]);
  assert.deepEqual(moveMentions([{ from: 4, to: 8 }], `x${before}`, before), [{ from: 3, to: 7 }]);
});

test("an edit across a mention is refused", () => {
  assert.equal(moveMentions([{ from: 1, to: 4 }], "1.1 x", "1.2 x"), null);
});

test("a suggestion goes in whole, with a line to write on", () => {
  assert.equal(toggleLine("", "Suggestion: Delete the old job"), "Suggestion: Delete the old job\n");
  assert.equal(plainLine("  Keep it — the cost is small ⭐ "), "Keep it — the cost is small");
});

test("suggestions sit apart from what is in the draft", () => {
  assert.equal(toggleLine("1.1 Commit: Yes", "Suggestion: B"), "1.1 Commit: Yes\n\nSuggestion: B\n");
  assert.equal(toggleLine("Suggestion: A\nI like it", "Suggestion: B"), "Suggestion: A\nI like it\n\nSuggestion: B\n");
});

test("the same suggestion takes it back and leaves what was written", () => {
  assert.equal(toggleLine("Suggestion: A\n", "Suggestion: A"), "");
  assert.equal(toggleLine("note\n\nSuggestion: A\n", "Suggestion: A"), "note");
  assert.equal(toggleLine("Suggestion: A\nI like it", "Suggestion: A"), "I like it");
});

test("a line that is not done goes in under its own name", () => {
  assert.equal(toggleLine("", "Not done: Steering is untested"), "Not done: Steering is untested\n");
});

test("taking back the first line leaves no blank line at the top", () => {
  assert.equal(toggleAnswer("1.2 Commit: Option 2\n\nSuggestion: A\n", pick(1, 2)), "Suggestion: A");
  assert.equal(toggleLine("Suggestion: A\n\n1.1 Commit: Yes", "Suggestion: A"), "1.1 Commit: Yes");
});
