import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import { installTechniqueRangePatch } from "../scripts/features/techniques/range.mjs";
import { registerTechniqueRollData } from "../scripts/features/techniques/rolldata.mjs";
import { installTechniqueSaveDCPatch } from "../scripts/features/techniques/save-dc.mjs";
import { computeTechniqueDerived } from "../scripts/features/techniques/model.mjs";

Math.clamp ??= (value, min, max) => Math.min(Math.max(value, min), max);

const TECHNIQUE = "naruto-d20.technique";

describe("technique level, save DC and range", () => {
  const originals = {};
  let Action, onRollData;
  beforeEach(() => {
    for (const key of ["Hooks", "pf1", "RollPF"]) originals[key] = globalThis[key];
    // PF1e 12.1: an action asks its item first, and the hook runs for both.
    Action = class {
      constructor(item, data) {
        Object.assign(this, { item, range: {}, save: {} }, data);
      }
      getRollData() {
        const result = this.item.getRollData();
        onRollData(this, result);
        return result;
      }
      getDC() {
        return "pf1";
      }
      getRange() {
        return "pf1";
      }
    };
    globalThis.Hooks = {
      on: (name, fn) => {
        assert.equal(name, "pf1.rollData");
        onRollData = fn;
      },
    };
    globalThis.RollPF = { safeRollSync: (formula) => ({ total: Number(formula) }) };
    globalThis.pf1 = { models: { components: { Action } } };
    registerTechniqueRollData();
    installTechniqueSaveDCPatch();
    installTechniqueRangePatch();
  });
  afterEach(() => {
    for (const [key, value] of Object.entries(originals)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  });

  const makeActor = (flags = {}) => ({
    items: [],
    flags: { "naruto-d20": flags },
    system: {
      details: { level: { value: 7 } },
      attributes: { hd: { total: 7 } },
      skills: {},
      abilities: { int: { mod: 3 } },
    },
  });
  const makeItem = ({ type = TECHNIQUE, mastery = 0, actor = makeActor() } = {}) => {
    const system = { rank: 4, complexity: "E-Class", discipline: "Ninjutsu", mastery };
    system.derived = computeTechniqueDerived(system);
    return {
      type,
      actor,
      system,
      getRollData() {
        const result = { cl: "pf1" };
        onRollData(this, result);
        return result;
      },
    };
  };

  it("adds the mastery level to @cl on the technique and its actions", () => {
    const item = makeItem({ mastery: 5 });
    assert.equal(item.getRollData().cl, 12);
    assert.equal(new Action(item).getRollData().cl, 12);
    assert.equal(makeItem({ mastery: 0 }).getRollData().cl, 7);
  });

  it("offers the strength rank, and leaves other items alone", () => {
    assert.equal(makeItem().getRollData().strRankLevel, 0);
    assert.deepEqual(makeItem({ type: "spell" }).getRollData(), { cl: "pf1" });
  });

  it("works for a technique without an actor", () => {
    const item = makeItem({ mastery: 5 });
    item.actor = null;
    assert.equal(item.getRollData().cl, 5);
  });

  it("adds rank, ability, the action's own DC and buffs to the save DC", () => {
    const flags = { techniqueDC: { all: { buffBonus: 1 }, nin: { buffBonus: 2 } } };
    const action = new Action(makeItem({ actor: makeActor(flags) }), { save: { dc: "1" } });
    assert.equal(action.getDC({ dcBonus: 1 }), 10 + 4 + 3 + 1 + 1 + 1 + 2);
    assert.equal(new Action(makeItem({ type: "spell" })).getDC(), "pf1");
  });

  it("measures close, medium and long by the technique's level", () => {
    const item = makeItem({ mastery: 5 });
    const range = (units, options, extra) =>
      new Action(item, { range: { units, ...extra } }).getRange(options);
    assert.equal(range("close"), 40);
    assert.equal(range("medium"), 80);
    assert.equal(range("long"), 120);
    assert.equal(range("close", { type: "max" }, { maxIncrements: 2 }), 80);
    assert.equal(range("close", { type: "min" }), 0);
    assert.equal(range("ft"), "pf1");
  });
});
