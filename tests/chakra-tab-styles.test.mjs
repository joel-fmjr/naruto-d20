import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { it } from "node:test";

// Foundry hides closed tabs from a low-priority CSS layer, so any `display` we
// set on the tab element itself keeps it on screen over the open tab.
it("no style sets display on the Chakra tab element unless it is the open tab", () => {
  const dir = new URL("../styles/actor/", import.meta.url);
  const css = readdirSync(dir)
    .map((file) => readFileSync(new URL(file, dir), "utf8"))
    .join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "");

  const offenders = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, , body]) => /(^|[;\s])display\s*:/.test(body))
    .flatMap(([, selectors]) => selectors.split(",").map((selector) => selector.trim()))
    .filter((selector) => {
      const target = selector.split(/[\s>+~]+/).at(-1);
      return /\.chakra(?![\w-])/.test(target) && !target.includes(".active");
    });
  assert.deepEqual(offenders, []);
});
