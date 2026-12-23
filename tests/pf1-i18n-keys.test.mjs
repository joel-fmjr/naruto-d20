import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

/**
 * PF1e keys this module may cite, each one a string in PF1e 12.1. Before adding
 * one, check it in PF1e's lang/en.json; a key PF1e lacks belongs under
 * NarutoD20.* in this module's language files.
 */
const checkedKeys = readJson("tests/fixtures/pf1-v12-i18n-keys.json");
const PF1_LANG = "../foundryvtt-pathfinder1-v12.1/lang/en.json";

const sources = ["scripts", "templates"].flatMap((root) =>
  readdirSync(root, { recursive: true })
    .filter((file) => /\.(mjs|hbs)$/.test(file))
    .map((file) => ({ file: join(root, file), text: readFileSync(join(root, file), "utf8") })),
);

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

/** A key exists only when it resolves to a string; a namespace object does not count. */
function isString(lang, key) {
  return typeof key.split(".").reduce((node, part) => node?.[part], lang) === "string";
}

/** Keys cited in the sources. A key built at run time shows up truncated, ending in a dot. */
function citedKeys(pattern) {
  return sources.flatMap(({ file, text }) =>
    Array.from(text.matchAll(pattern), ([key]) => ({ file, key })),
  );
}

describe("PF1e i18n keys", () => {
  it("cites only keys checked against PF1e 12.1", () => {
    // The lookbehind skips code such as CONFIG.PF1.buffTargets.
    const cited = citedKeys(/(?<![\w.])PF1\.[\w.]*/g);
    assert.ok(cited.length > 0, "the scan found no PF1.* key");

    const unchecked = cited.filter(({ key }) => !checkedKeys.includes(key));
    assert.deepEqual(unchecked, []);
  });

  it(
    "lists only keys PF1e 12.1 defines as strings",
    { skip: !existsSync(PF1_LANG) && "PF1e 12.1 source not available" },
    () => {
      const lang = readJson(PF1_LANG);
      assert.deepEqual(
        checkedKeys.filter((key) => !isString(lang, key)),
        [],
      );
    },
  );

  for (const file of ["lang/en.json", "lang/pt-BR.json"]) {
    it(`finds every replacement key in ${file}`, () => {
      const lang = readJson(file);
      const cited = citedKeys(/NarutoD20\.Common\.[\w.]*/g);
      assert.ok(cited.length > 0, "the scan found no NarutoD20.Common.* key");

      assert.deepEqual(
        cited.filter(({ key }) => !isString(lang, key)),
        [],
      );
    });
  }
});
