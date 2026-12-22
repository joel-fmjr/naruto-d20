import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const css = readFileSync(new URL("../styles/apps/technique-browser.css", import.meta.url), "utf8");

/** The declarations of the rule whose selector ends in `tail`, for both browsers. */
function rule(tail) {
  const selector = `:is(.naruto-technique-browser, .naruto-feat-browser) ${tail} {`;
  const start = css.indexOf(selector);
  assert.notEqual(start, -1, selector);
  return css.slice(start, css.indexOf("}", start));
}

// PF1e 12 no longer styles the V1 browser our two windows borrowed the layout from.
describe("compendium browser layout", () => {
  it("puts the filters beside the entries", () => {
    assert.match(rule(".compendium-browser-content"), /display: flex/);
    assert.match(rule("aside.sidebar"), /flex: 0 0 300px/);
    assert.match(rule(".directory-list"), /overflow: hidden auto/);
  });

  it("hides a collapsed filter group", () => {
    assert.match(rule(".filter-content.collapsed"), /display: none/);
  });
});
