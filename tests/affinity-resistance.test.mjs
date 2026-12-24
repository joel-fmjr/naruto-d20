import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

globalThis.game ??= { i18n: { localize: (key) => key } };
globalThis.pf1 ??= { config: {} };
const hooks = {};
globalThis.Hooks = { on: (name, handler) => (hooks[name] = handler), once: () => {} };

const { prepareBaseActorData, prepareDerivedActorData } =
  await import("../scripts/features/actor-stats/derived-data.mjs");
const { registerActorDataHooks } = await import("../scripts/lifecycle/actor-data.mjs");

const FIRE = { amount: 10, types: ["fire"], operator: true };

/** An actor with PF1e 11.11's shape for energy resistance. */
function prepare({ primary, level = 10, value = [], custom = "" }) {
  const actor = {
    type: "character",
    flags: { "naruto-d20": { chakra: { nature: { primary, secondary: [] } } } },
    system: {
      details: { level: { value: level } },
      abilities: {},
      skills: {},
      traits: { eres: { value, custom } },
    },
  };
  prepareBaseActorData(actor);
  prepareDerivedActorData(actor);
  return actor.system.traits.eres;
}
const list = (eres) => eres.value.map(({ amount, types }) => [amount, ...types]);

describe("energy resistance from the elemental affinity", () => {
  beforeEach(() => registerActorDataHooks());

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
    const eres = prepare({ primary: "Earth", value: [FIRE], custom: "Cold 5" });
    assert.deepEqual(list(eres), [
      [10, "fire"],
      [5, "water"],
    ]);
    assert.equal(eres.custom, "Cold 5");
  });

  it("leaves the stored list alone", () => {
    const value = [FIRE];
    prepare({ primary: "Earth", value });
    assert.deepEqual(value, [FIRE]);
  });

  it("does not repeat an element the actor already resists", () => {
    assert.deepEqual(list(prepare({ primary: "Water", value: [FIRE] })), [[10, "fire"]]);
  });

  it("is not saved with the actor when PF1e's editor sends it back", () => {
    const { value } = prepare({ primary: "Earth", value: [FIRE] });
    const changes = { system: { traits: { eres: { value: structuredClone(value) } } } };
    hooks.preUpdateActor({}, changes);
    assert.deepEqual(changes.system.traits.eres.value, [FIRE]);
  });

  it("does not touch other updates", () => {
    const changes = { name: "x" };
    hooks.preUpdateActor({}, changes);
    assert.deepEqual(changes, { name: "x" });
  });
});
