import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

const MODULE = "naruto-d20";
const setPath = (object, path, value) => {
  const keys = path.split(".");
  const last = keys.pop();
  let target = object;
  for (const key of keys) target = target[key] ??= {};
  target[last] = value;
};

const hooks = {};
globalThis.Hooks = { on: (name, handler) => (hooks[name] = handler) };
globalThis.window = globalThis;
globalThis.foundry = {
  utils: {
    deepClone: structuredClone,
    expandObject: (flat) => ({ ...flat }), // makeActor().update takes flat paths
    mergeObject: Object.assign,
  },
};
globalThis.game = {
  user: { id: "user" },
  i18n: { localize: (key) => key, format: (key) => key },
  settings: { get: () => true },
};

const { drawFromReserve, grantTemporaryChakra, payChakra, refundChakra } =
  await import("../scripts/features/chakra/ledger.mjs");
const { applyTrainingChakraDeduction } = await import("../scripts/data/training-progression.mjs");
const { registerRestHook } = await import("../scripts/lifecycle/rest.mjs");
const { registerTurnMaintenance } =
  await import("../scripts/features/automation/maintenance/turn-maintenance.mjs");
const { applyBuffToTarget } = await import("../scripts/features/automation/buffs/application.mjs");
registerTurnMaintenance();
registerRestHook();

/** What PF1e does on a rest: collect the operations, then commit them together. */
async function rest(actor) {
  const operations = [];
  await hooks["pf1.rest.configure"](actor, {}, operations);
  for (const { documentName, updates } of operations) {
    if (documentName === "Item") await actor.updateEmbeddedDocuments("Item", updates);
    else for (const { _id, ...changes } of updates) await actor.update(changes);
  }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

function makeActor({ temp = 0, pool = 20, reserve = 20, grant = 0 } = {}) {
  const items = new Map();
  const actor = {
    type: "character",
    isOwner: true,
    items,
    effects: [],
    system: { attributes: { hd: { total: 1 } }, traits: {} },
    flags: {
      [MODULE]: {
        chakra: { pool: { temp, value: pool, max: 30 }, reserve: { value: reserve, max: 20 } },
      },
    },
    async update(changes) {
      for (const [path, value] of Object.entries(changes)) setPath(actor, path, value);
    },
    async updateEmbeddedDocuments(_type, updates) {
      for (const { _id, ...changes } of updates) {
        for (const [path, value] of Object.entries(changes)) setPath(items.get(_id), path, value);
      }
    },
    conditionChecks: 0,
    async setConditions() {
      actor.conditionChecks++;
      return {};
    },
  };
  items[Symbol.iterator] = () => items.values();
  if (grant) {
    items.set("buff", {
      id: "buff",
      type: "buff",
      actor,
      flags: { [MODULE]: { temporaryChakra: { remaining: grant } } },
    });
  }
  return actor;
}

const chakraOf = ({ flags }) => {
  const { pool, reserve } = flags[MODULE].chakra;
  return { temp: pool.temp, pool: pool.value, reserve: reserve.value };
};
const grantLeft = (actor) => actor.items.get("buff").flags[MODULE].temporaryChakra.remaining;

async function endBuff(actor) {
  const buff = actor.items.get("buff");
  actor.items.delete("buff");
  hooks.deleteItem(buff, {}, "user");
  await settle();
}

describe("temporary chakra granted by a buff", () => {
  let actor;
  beforeEach(() => {
    actor = makeActor({ temp: 10, grant: 10 });
  });

  for (const [name, spend] of [
    ["a technique", () => payChakra(actor, 10)],
    ["training", () => applyTrainingChakraDeduction(actor, 10)],
    ["a rest", () => rest(actor)],
    [
      "an unlinked token's rest",
      () => {
        actor.isToken = true;
        return rest(actor);
      },
    ],
  ]) {
    it(`does not take other temporary chakra after ${name} used it up`, async () => {
      await spend();
      await settle();
      assert.equal(grantLeft(actor), 0);
      await grantTemporaryChakra(actor, 6);
      await endBuff(actor);
      assert.equal(chakraOf(actor).temp, 6);
    });
  }

  it("still goes away unspent with the buff", async () => {
    await endBuff(actor);
    assert.equal(chakraOf(actor).temp, 0);
  });

  it("returns to the buff when a training roll is refunded", async () => {
    const paid = await applyTrainingChakraDeduction(actor, 14);
    assert.deepEqual(chakraOf(actor), { temp: 0, pool: 16, reserve: 20 });
    await refundChakra(actor, paid);
    assert.deepEqual(chakraOf(actor), { temp: 10, pool: 20, reserve: 20 });
    assert.equal(grantLeft(actor), 10);
  });

  it("is not refunded once its buff has ended", async () => {
    const paid = await applyTrainingChakraDeduction(actor, 14);
    await endBuff(actor);
    await refundChakra(actor, paid);
    assert.deepEqual(chakraOf(actor), { temp: 0, pool: 20, reserve: 20 });
  });
});

describe("using a technique again while its buff is active", () => {
  const buffDoc = (changes) => ({
    uuid: "Compendium.buffs.life",
    toObject: () => ({ _id: "source", type: "buff", system: { changes } }),
  });
  const lifeGate = buffDoc([{ target: "temporaryChakra", operator: "add", formula: "8" }]);
  /** The buff already on the actor, with `grant` temporary chakra left of its own. */
  const reuse = async (doc, { temp, grant }) => {
    const actor = makeActor({ temp, grant: 1 });
    const buff = actor.items.get("buff");
    buff.flags[MODULE] = { sourceId: doc.uuid, temporaryChakra: { remaining: grant } };
    buff.system = { active: true };
    buff.update = (changes) => actor.updateEmbeddedDocuments("Item", [{ _id: "buff", ...changes }]);
    actor.items.find = (test) => [...actor.items.values()].find(test);
    await applyBuffToTarget(doc, actor);
    return actor;
  };

  it("grants its temporary chakra again after it was spent", async () => {
    const actor = await reuse(lifeGate, { temp: 0, grant: 0 });
    assert.deepEqual([chakraOf(actor).temp, grantLeft(actor)], [8, 8]);
  });

  it("adds to what is left, and the buff still takes back only its own", async () => {
    const actor = await reuse(lifeGate, { temp: 9, grant: 3 }); // 6 from another source
    assert.deepEqual([chakraOf(actor).temp, grantLeft(actor)], [17, 11]);
    await endBuff(actor);
    assert.equal(chakraOf(actor).temp, 6);
  });

  it("grants nothing for a buff without temporary chakra", async () => {
    const actor = await reuse(buffDoc([]), { temp: 2, grant: 0 });
    assert.deepEqual([chakraOf(actor).temp, grantLeft(actor)], [2, 0]);
  });
});

describe("chakra ledger", () => {
  it("refunds rolls made before grants were recorded", async () => {
    const actor = makeActor();
    await refundChakra(actor, { fromTemp: 2, fromPool: 3 });
    assert.deepEqual(chakraOf(actor), { temp: 2, pool: 23, reserve: 20 });
  });

  it("burns the reserve when a technique empties the pool, but not when training does", async () => {
    const caster = makeActor({ pool: 10 });
    await payChakra(caster, 10);
    assert.deepEqual(chakraOf(caster), { temp: 0, pool: 1, reserve: 0 });

    const student = makeActor({ pool: 10 });
    await applyTrainingChakraDeduction(student, 10);
    assert.deepEqual(chakraOf(student), { temp: 0, pool: 0, reserve: 20 });
  });

  it("moves reserve to temporary chakra and reviews the conditions", async () => {
    const actor = makeActor({ reserve: 8 });
    await drawFromReserve(actor, 5);
    assert.deepEqual(chakraOf(actor), { temp: 5, pool: 20, reserve: 3 });
    assert.equal(actor.conditionChecks, 1);
  });
});
