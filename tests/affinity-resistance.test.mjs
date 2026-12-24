import assert from "node:assert/strict";
import { describe, it } from "node:test";

globalThis.game ??= { i18n: { localize: (key) => key } };
globalThis.pf1 ??= { config: {} };

const { prepareBaseActorData, prepareDerivedActorData } =
  await import("../scripts/features/actor-stats/derived-data.mjs");

const FIRE = { formula: "10", amount: 10, types: new Set(["fire"]) };

/** An actor with PF1e 12's shape for energy resistance. */
function prepare({ primary, level = 10, resistances = [] }) {
  const actor = {
    type: "character",
    flags: { "naruto-d20": { chakra: { nature: { primary, secondary: [] } } } },
    system: {
      details: { level: { value: level } },
      abilities: {},
      skills: {},
      traits: { eres: [...resistances] },
    },
  };
  prepareBaseActorData(actor);
  prepareDerivedActorData(actor);
  return actor.system.traits.eres;
}
const list = (eres) => eres.map(({ amount, types }) => [amount, ...types]);

describe("energy resistance from the elemental affinity", () => {
  for (const [primary, resisted] of [
    ["Fire", "wind"],
    ["Wind", "electric"],
    ["Lightning", "earth"],
    ["Earth", "water"],
    ["Water", "fire"],
  ]) {
    it(`${primary} resists ${resisted}`, () => {
      assert.deepEqual(list(prepare({ primary })), [[5, resisted]]);
    });
  }

  it("grows at levels 10, 15 and 20", () => {
    const amounts = [9, 10, 15, 20].map(
      (level) => list(prepare({ primary: "Fire", level }))[0]?.[0],
    );
    assert.deepEqual(amounts, [undefined, 5, 10, 15]);
  });

  it("keeps the actor's own resistances", () => {
    assert.deepEqual(list(prepare({ primary: "Earth", resistances: [FIRE] })), [
      [10, "fire"],
      [5, "water"],
    ]);
  });

  it("does not repeat an element the actor already resists", () => {
    assert.deepEqual(list(prepare({ primary: "Water", resistances: [FIRE] })), [[10, "fire"]]);
  });
});
