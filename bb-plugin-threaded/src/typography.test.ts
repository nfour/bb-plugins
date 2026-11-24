import assert from "node:assert/strict";
import { test } from "node:test";
import { isTextValue } from "./shared.ts";
import { fontFamily, projectLook, textLook } from "./typography.ts";

// The shipped defaults carry a look; these turn it off so each test sees only what it sets.
const PLAIN = { projectColor: "", projectWeight: "default", projectCase: "asis", threadWeight: "default", fadeColor: "" };

test("a list with no text choices gets nothing", () => {
  assert.deepEqual(textLook(PLAIN), { vars: {}, attrs: {} });
});

test("each target writes only its own changes", () => {
  const look = textLook({ ...PLAIN, projectColor: "#112233", projectWeight: "700", sectionSize: 14, sectionCase: "caps", threadSlant: true, threadFont: "mono" });
  assert.equal(look.vars["--threaded-project-color"], "#112233");
  assert.equal(look.vars["--threaded-project-weight"], "700");
  assert.equal(look.vars["--threaded-section-size"], "14px");
  assert.match(look.vars["--threaded-thread-font"]!, /monospace/);
  assert.deepEqual(look.attrs, { "data-section-case": "caps", "data-thread-slant": "" });
  assert.equal(Object.keys(look.vars).length, 4);
});

test("a size back at its default writes nothing", () => {
  assert.deepEqual(textLook({ ...PLAIN, sectionSize: 11, projectSize: 13, threadSize: 13 }).vars, {});
});

test("a saved value that is not a colour is not used", () => {
  assert.deepEqual(textLook({ ...PLAIN, threadColor: "red;background:url(x)" }).vars, {});
});

test("a custom family is quoted, and a list is kept as typed", () => {
  assert.equal(fontFamily("custom", "Fira Code"), '"Fira Code", system-ui, sans-serif');
  assert.equal(fontFamily("custom", "Inter, sans-serif"), "Inter, sans-serif");
  assert.equal(fontFamily("custom", ""), null);
  assert.equal(fontFamily("default", "Inter"), null);
});

test("a family name cannot carry anything but a name", () => {
  assert.equal(isTextValue("threadFontName", "Fira Code"), true);
  assert.equal(isTextValue("threadFontName", "x;color:red"), false);
  assert.equal(isTextValue("threadFontName", "url(x)"), false);
  assert.equal(fontFamily("custom", "x;color:red"), null);
  assert.equal(isTextValue("threadColor", ""), true);
  assert.equal(isTextValue("threadColor", "#abcdef"), true);
  assert.equal(isTextValue("threadColor", "red"), false);
});

test("a project title outside the list takes only the Project text settings", () => {
  const look = projectLook({ ...PLAIN, projectCase: "minis", projectWeight: "700", projectSlant: true, threadCase: "caps", threadWeight: "300" });
  assert.deepEqual(look.vars, { "--threaded-project-weight": "700" });
  assert.deepEqual(look.attrs, { "data-project-case": "minis", "data-project-slant": "" });
});
