import assert from "node:assert/strict";
import { test } from "node:test";
import { CARD_ACTIONS, CARD_ROWS, moveCardItem, readCardOff, readCardOrder, withCardOff } from "./cardLayout.ts";
import { SETTINGS } from "./shared.ts";

test("the defaults name every action and row, in the order asked for", () => {
  assert.deepEqual(readCardOrder(SETTINGS.hoverActionOrder.default, CARD_ACTIONS), ["float", "settle", "folder", "pin", "super", "rename", "split", "more"]);
  assert.deepEqual(readCardOrder(SETTINGS.hoverSectionOrder.default, CARD_ROWS), ["actions", "title", "messages", "composer", "location", "times", "ports"]);
});

test("a saved order drops unknown names and repeats, and gains what it lacks", () => {
  assert.deepEqual(readCardOrder("more,nope,pin,more", ["pin", "more", "split"] as const), ["more", "split", "pin"]);
  // A new action lands where the default order has it, not at the end.
  assert.deepEqual(readCardOrder("float,settle,pin,super,rename,split,more", CARD_ACTIONS), ["float", "settle", "folder", "pin", "super", "rename", "split", "more"]);
});

test("moving stops at the ends", () => {
  assert.deepEqual(moveCardItem(["a", "b", "c"], 1, -1), ["b", "a", "c"]);
  assert.deepEqual(moveCardItem(["a", "b"], 0, -1), ["a", "b"]);
  assert.deepEqual(moveCardItem(["a", "b"], 1, 1), ["a", "b"]);
});

test("the left-out list adds and removes", () => {
  const off = readCardOff("split,nope", CARD_ACTIONS);
  assert.deepEqual([...off], ["split"]);
  assert.equal(withCardOff(off, "pin", true), "split,pin");
  assert.equal(withCardOff(off, "split", false), "");
});
