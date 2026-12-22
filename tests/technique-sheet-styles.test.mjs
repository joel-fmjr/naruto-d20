import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { it } from "node:test";

const files = readdirSync("styles/item").map((file) => `styles/item/${file}`);

it("scopes every technique sheet rule to the technique sheet", () => {
  for (const file of files) {
    const css = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const selectors = [...css.matchAll(/([^{}]+)\{/g)]
      .flatMap(([, list]) => list.split(/,(?![^(]*\))/))
      .map((selector) => selector.trim());
    assert.ok(selectors.length > 0, file);
    const unscoped = selectors.filter((s) => !s.startsWith(".naruto-d20-technique-sheet"));
    assert.deepEqual(unscoped, [], file);
  }
});

it("takes its colours from the theme, so the sheet is readable in light and dark", () => {
  for (const file of files) {
    assert.doesNotMatch(readFileSync(file, "utf8"), /#[0-9a-f]{3,8}\b|rgba?\(/i, file);
  }
});

it("lists every item style in the manifest", () => {
  const manifest = JSON.parse(readFileSync("module.json", "utf8"));
  const styles = manifest.styles.map((style) => style.src ?? style);
  assert.deepEqual(
    files.filter((file) => !styles.includes(file)),
    [],
  );
});
