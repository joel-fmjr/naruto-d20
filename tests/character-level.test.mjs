import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

const system = (level, cr, hd = 0) => ({
  details: { level: { value: level }, cr: { total: cr } },
  attributes: { hd: { total: hd } },
  abilities: { con: { mod: 2 } },
  skills: { ckc: { rank: 9 } },
  traits: {},
});
const actor = (...numbers) => ({ type: "npc", flags: {}, system: system(...numbers) });

describe("character level", () => {
  const modules = {};
  before(async () => {
    globalThis.game = { i18n: { localize: (key) => key } };
    globalThis.pf1 = { config: {} };
    for (const path of [
      "features/actor-stats/character-level",
      "features/actor-stats/derived-data",
      "features/techniques/rolldata",
      "features/techniques/dispel-check",
      "features/chakra/bonus-sources",
    ])
      Object.assign(modules, await import(`../scripts/${path}.mjs`));
  });

  for (const [what, numbers, expected] of [
    ["class levels, whatever the CR", [7, 3, 7], 7],
    ["the CR without class levels", [0, 9], 9],
    ["the CR rather than racial Hit Dice", [0, 9, 14], 9],
    ["1 for a CR below 1", [0, 0.5], 1],
    ["0 with neither", [0, 0], 0],
  ]) {
    it(`is ${what}`, () => assert.equal(modules.characterLevel(actor(...numbers)), expected));
  }

  it("is 0 for a character without classes, who has no CR", () => {
    assert.equal(modules.characterLevel({ system: { details: { level: { value: 0 } } } }), 0);
    assert.equal(modules.characterLevel(null), 0);
  });

  it("is the same for chakra, techniques and dispelling", () => {
    const npc = actor(0, 9, 14);
    modules.prepareBaseActorData(npc);
    modules.prepareDerivedActorData(npc);
    const { learn, chakra } = npc.flags["naruto-d20"];
    assert.equal(learn.nin.base, 9);
    assert.deepEqual([chakra.pool.max, chakra.reserve.max], [38, 18]);
    const sum = ({ sources }) => sources.reduce((total, { value }) => total + value, 0);
    assert.equal(sum(modules.buildChakraPoolBreakdown(npc)), 38);
    assert.equal(sum(modules.buildChakraReserveBreakdown(npc)), 18);
    assert.equal(modules.getTechniqueCasterLevel({ system: {} }, npc), 9);
    assert.equal(modules.dispelTrainedBonus(npc), 3);
  });
});
