import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (lang) =>
  JSON.parse(readFileSync(new URL(`../lang/${lang}.json`, import.meta.url), "utf8"));
const flatten = (node, prefix = "") =>
  Object.entries(node).flatMap(([key, value]) =>
    typeof value === "object" ? flatten(value, `${prefix}${key}.`) : [[prefix + key, value]],
  );
const placeholders = (text) => [...text.matchAll(/{(\w+)}/g)].map((match) => match[1]).sort();

test("pt-BR translates every English message, with the same placeholders", () => {
  const translated = Object.fromEntries(flatten(read("pt-BR")));
  const wrong = flatten(read("en"))
    .filter(
      ([key, text]) =>
        !(key in translated) || placeholders(translated[key]).join() !== placeholders(text).join(),
    )
    .map(([key]) => key);
  assert.deepEqual(wrong, []);
});
