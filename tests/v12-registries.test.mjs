import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import { registerDamageTypes } from "../scripts/data/damage-types.mjs";
import {
  prepareBaseActorData,
  prepareDerivedActorData,
} from "../scripts/features/actor-stats/derived-data.mjs";
import { registerRankRollData } from "../scripts/features/automation/ranks/rolldata.mjs";
import { registerChakraConditions } from "../scripts/features/chakra/conditions.mjs";

// Foundry adds Math.clamp at runtime.
Math.clamp ??= (value, min, max) => Math.min(Math.max(value, min), max);

const originals = {};
beforeEach(() => {
  for (const key of ["pf1", "Hooks", "game"]) originals[key] = globalThis[key];
});
afterEach(() => {
  for (const [key, value] of Object.entries(originals)) {
    if (value === undefined) delete globalThis[key];
    else globalThis[key] = value;
  }
});

const makeRegistry = () => {
  const entries = new Map();
  return { entries, register: (ns, id, value) => entries.set(id, { ns, ...value }) };
};

describe("PF1e v12 registries", () => {
  it("registers the four elemental damage types", () => {
    const registry = makeRegistry();
    registerDamageTypes(registry);
    assert.deepEqual([...registry.entries.keys()], ["earth", "water", "wind", "holy"]);
  });

  it("registers both chakra conditions before translations load", () => {
    // PF1e fires pf1.register.Conditions before pf1.registry or game.i18n are usable.
    delete globalThis.pf1;
    delete globalThis.game;
    const registry = makeRegistry();
    registerChakraConditions(registry);
    assert.deepEqual(
      [...registry.entries.values()].map((c) => c.name),
      ["NarutoD20.Conditions.LowReserves.Name", "NarutoD20.Conditions.ChakraDepletion.Name"],
    );
  });
});

describe("elemental resistance", () => {
  const makeActor = (eres = []) => ({
    type: "character",
    flags: { "naruto-d20": { chakra: { nature: { primary: "Fire", secondary: [] } } } },
    system: {
      details: { level: { value: 10 } },
      abilities: { con: { mod: 0 } },
      skills: {},
      traits: { eres },
    },
  });
  const prepare = (actor) => {
    globalThis.pf1 = { config: { abilitiesShort: {} } };
    prepareBaseActorData(actor);
    prepareDerivedActorData(actor);
  };

  it("adds resistance 5 once to a level 10 fire-natured actor", () => {
    const actor = makeActor();
    prepare(actor);
    prepare(actor);
    assert.deepEqual(actor.system.traits.eres, [
      { formula: "5", amount: 5, types: new Set(["wind"]) },
    ]);
  });

  it("keeps a resistance the actor already has", () => {
    const own = { formula: "20", amount: 20, types: new Set(["wind"]) };
    const actor = makeActor([own]);
    prepare(actor);
    assert.deepEqual(actor.system.traits.eres, [own]);
  });

  it("prepares an actor with no skill items yet", () => {
    const actor = makeActor();
    delete actor.system.skills;
    prepare(actor);
    assert.equal(actor.flags["naruto-d20"].learn.nin.synergyBonus, 0);
  });
});

describe("rank roll data", () => {
  const getHandler = () => {
    const hooks = {};
    globalThis.Hooks = { on: (name, fn) => (hooks[name] = fn) };
    registerRankRollData();
    assert.deepEqual(Object.keys(hooks), ["pf1.rollData"]);
    return hooks["pf1.rollData"];
  };
  const rankFlags = {
    "naruto-d20": {
      maintenanceBuff: { key: "KOUSOKU", sourceTechniqueId: "t1", grantType: "paid" },
    },
  };

  it("leaves actor and action roll data alone", () => {
    const handler = getHandler();
    for (const document of [
      { type: "character" },
      { id: "action" },
      { type: "feat", flags: rankFlags },
    ]) {
      const data = {};
      handler(document, data);
      assert.deepEqual(data, {});
    }
  });

  it("adds speed rank values for an inactive rank buff", () => {
    const handler = getHandler();
    const actor = { items: [], system: {}, statuses: new Set() };
    const buff = {
      type: "buff",
      id: "b1",
      actor,
      flags: rankFlags,
      system: { active: false, level: 0 },
    };
    const data = { item: {} };
    handler(buff, data);
    assert.equal(typeof data.item.speedRank, "object");
  });

  it("adds the carrying multiplier once when several strength rank buffs are active", () => {
    const hook = getHandler();
    const rank = (id, grantType, level) => ({
      id,
      type: "buff",
      system: { active: true, level },
      flags: { "naruto-d20": { maintenanceBuff: { key: "JOURYOKU", grantType } } },
    });
    const carry = (...buffs) => {
      const actor = { items: buffs };
      return buffs.map((buff) => {
        const data = { item: {} };
        hook(Object.assign(buff, { actor }), data);
        return data.item.strRank.carryMult;
      });
    };
    assert.deepEqual(carry(rank("a", "temp", 2), rank("b", "paid", 3)), [0, 2]);
    assert.deepEqual(carry(rank("a", "bonus", 2), rank("b", "paid", 3)), [0, 2.5]);
    // A penalty lowers the rank but never what the character can carry.
    assert.deepEqual(carry(rank("a", "penalty", 1), rank("b", "paid", 3)), [0, 2]);
  });
});
