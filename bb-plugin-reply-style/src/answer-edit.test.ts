import assert from "node:assert/strict";
import { test } from "node:test";
import { moveMentions, toggleAnswer } from "./answer-edit.ts";

test("the first click writes the path", () => {
  assert.equal(toggleAnswer("", 1, 2), "1.2");
});

test("answers share a line, in question order", () => {
  assert.equal(toggleAnswer("2.1", 1, 3), "1.3 2.1");
});

test("another option replaces the question's answer", () => {
  assert.equal(toggleAnswer("1.1 2.1", 1, 2), "1.2 2.1");
});

test("the same option takes it back", () => {
  assert.equal(toggleAnswer("1.1 2.1", 1, 1), "2.1");
  assert.equal(toggleAnswer("1.1", 1, 1), "");
  assert.equal(toggleAnswer("my note\n\n1.1", 1, 1), "my note");
});

test("typed answers on separate lines are gathered", () => {
  assert.equal(toggleAnswer("1.2\n2.1\n3.1", 2, 2), "1.2 2.2 3.1");
});

test("what the user wrote stays", () => {
  assert.equal(toggleAnswer("use the second one", 1, 2), "use the second one\n\n1.2");
  assert.equal(toggleAnswer("1.1\nand keep the tests", 2, 1), "1.1 2.1\nand keep the tests");
});

test("a version number in a sentence is not an answer", () => {
  assert.equal(toggleAnswer("needs node 1.2 first", 1, 1), "needs node 1.2 first\n\n1.1");
});

test("mentions move with the edit", () => {
  const before = "1.1\nsee file";
  const after = toggleAnswer(before, 2, 1);
  assert.deepEqual(moveMentions([{ from: 8, to: 12 }], before, after), [{ from: 12, to: 16 }]);
  assert.deepEqual(moveMentions([{ from: 0, to: 2 }], "ab 1.1", "ab 1.2"), [{ from: 0, to: 2 }]);
});

test("an edit across a mention is refused", () => {
  assert.equal(moveMentions([{ from: 1, to: 4 }], "1.1 x", "1.2 x"), null);
});
