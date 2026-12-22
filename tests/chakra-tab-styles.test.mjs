import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { it } from "node:test";

// Foundry hides closed tabs from a low-priority CSS layer, so any `display` we
// set on the tab element itself keeps it on screen over the open tab.
for (const [folder, tab] of [
  ["actor", /\.chakra(?![\w-])/],
  ["item", /\.tab(?![\w-])/],
]) {
  it(`no style in styles/${folder} sets display on a tab unless it is the open one`, () => {
    const dir = new URL(`../styles/${folder}/`, import.meta.url);
    const css = readdirSync(dir)
      .map((file) => readFileSync(new URL(file, dir), "utf8"))
      .join("\n")
      .replace(/\/\*[\s\S]*?\*\//g, "");

    const offenders = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, , body]) => /(^|[;\s])display\s*:/.test(body))
      .flatMap(([, selectors]) => selectors.split(",").map((selector) => selector.trim()))
      .filter((selector) => {
        const target = selector.split(/[\s>+~]+/).at(-1);
        return tab.test(target) && !target.includes(".active");
      });
    assert.deepEqual(offenders, []);
  });
}

it("shows technique activation on NPC Lite, with one grid column per visible cell", () => {
  const css = readFileSync(new URL("../styles/actor/chakra-tab.css", import.meta.url), "utf8");
  const template = readFileSync(
    new URL("../templates/actor/chakra-tab.hbs", import.meta.url),
    "utf8",
  );
  const header = template.match(/<li class="[^"]*item-list-header[\s\S]*?<\/li>/)[0];
  const cells = [...header.matchAll(/<div class="(?:item-detail )?([\w-]+)"/g)].map(([, c]) => c);
  assert.equal(cells.length, 7);

  const [, hiddenList] = css.match(
    /\.lite \.chakra \.technique-list :is\(([^)]*)\)\s*\{\s*display: none;/,
  );
  const hidden = hiddenList.split(",").map((selector) => selector.trim().slice(1));
  assert.ok(!hidden.includes("spell-activation"));

  const [, columns] = css.match(
    /\.lite \.chakra \.technique-list li\s*\{\s*grid-template-columns: ([^;]*);/,
  );
  const visible = cells.filter((cell) => !hidden.includes(cell));
  assert.equal(columns.split(" ").length, visible.length);
});
