import assert from "node:assert/strict";
import test from "node:test";
import { labelPath } from "./diff-tab.ts";

test("a card's button names its file, whatever BB writes around it", () => {
  assert.equal(labelPath("Expand src/a.ts"), "src/a.ts");
  assert.equal(labelPath("Collapse docs/read me.md"), "docs/read me.md");
  assert.equal(labelPath("Expand src/old.ts -> src/new.ts"), "src/new.ts");
  assert.equal(labelPath("assets/old.png -> assets/new.png has no changes to expand"), "assets/new.png");
  assert.equal(labelPath("Copy path for src/a.ts"), null);
});
