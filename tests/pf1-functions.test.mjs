import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  PF1_FUNCTIONS,
  findMissingPf1Functions,
  warnMissingPf1Functions,
} from "../scripts/core/pf1-functions.mjs";

/** A `pf1` with every function on the list. */
function makePf1() {
  const root = {};
  for (const { path } of PF1_FUNCTIONS) {
    const keys = path.split(".");
    const name = keys.pop();
    let target = root;
    for (const key of keys) target = target[key] ??= {};
    target[name] = () => {};
  }
  return root;
}

describe("the PF1e functions the module changes", () => {
  it("are all found in a PF1e that has them", () => {
    assert.deepEqual(findMissingPf1Functions(makePf1()), []);
  });

  it("are reported once per feature that depends on them", () => {
    const pf1 = makePf1();
    delete pf1.models.components.Action.prototype.rollDamage;
    delete pf1.applications; // every sheet
    assert.deepEqual(
      findMissingPf1Functions(pf1).map(({ feature }) => feature),
      [
        "DamageMultiplier",
        "ActorSheets",
        "ActorSheets",
        "ActorSheets",
        "ActorSheets",
        "ActorSheets",
        "ActorSheets",
      ].concat(["ItemSheets", "ItemSheets"]),
    );
  });

  it("have a name for each feature in the language files", () => {
    const { NarutoD20 } = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url)));
    for (const { feature } of PF1_FUNCTIONS) assert.ok(NarutoD20.Pf1Changed[feature], feature);
  });
});

describe("the warning about missing PF1e functions", () => {
  const { game, ui } = globalThis;
  const originalError = console.error;
  let warnings;
  beforeEach(() => {
    warnings = [];
    console.error = () => {};
    globalThis.game = {
      user: { isGM: true },
      i18n: {
        localize: (key) => key.split(".").at(-1),
        format: (_key, { features }) => features,
        getListFormatter: () => ({ format: (list) => list.join(", ") }),
      },
    };
    globalThis.ui = { notifications: { warn: (...args) => warnings.push(args) } };
  });
  afterEach(() => {
    console.error = originalError;
    Object.assign(globalThis, { game, ui });
  });
  const missing = [
    { path: "a.b", feature: "ActorSheets" },
    { path: "a.c", feature: "ActorSheets" },
    { path: "d", feature: "TechniqueDC" },
  ];

  it("names each feature once and stays on screen", () => {
    warnMissingPf1Functions(missing);
    assert.deepEqual(warnings, [["ActorSheets, TechniqueDC", { permanent: true }]]);
  });

  it("is only for the GM, and only when something is missing", () => {
    warnMissingPf1Functions([]);
    globalThis.game.user.isGM = false;
    warnMissingPf1Functions(missing);
    assert.deepEqual(warnings, []);
  });
});
