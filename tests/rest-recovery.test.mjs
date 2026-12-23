import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import { buildRestUpdate } from "../scripts/features/chakra/rest-recovery.mjs";
import { takeTokenActorUpdates } from "../scripts/core/pf1-workarounds.mjs";
import { registerRestHook } from "../scripts/lifecycle/rest.mjs";

const POOL = "flags.naruto-d20.chakra.pool.value";
const TEMP = "flags.naruto-d20.chakra.pool.temp";
const RESERVE = "flags.naruto-d20.chakra.reserve.value";
const FULL_REST = { restoreDailyUses: true, restoreHealth: true, longTermCare: false };

const makeActor = ({ pool = 6, reserve = 0, depleted = false, ...rest } = {}) => ({
  id: "actor1",
  type: "character",
  pack: null,
  isToken: false,
  effects: [],
  statuses: new Set(depleted ? ["chakraDepletion"] : []),
  flags: {
    "naruto-d20": {
      hasChakra: false, // keeps the follow-up condition check from needing Foundry
      chakra: { pool: { value: pool, max: 20, temp: 3 }, reserve: { value: reserve, max: 20 } },
    },
  },
  system: { attributes: { hd: { total: 6 } } },
  updates: [],
  async update(data) {
    this.updates.push(data);
  },
  ...rest,
});

describe("buildRestUpdate", () => {
  it("fills the pool, clears temporary chakra and recovers 1 reserve per HD", () => {
    assert.deepEqual(buildRestUpdate(makeActor(), FULL_REST), {
      [TEMP]: 0,
      [POOL]: 20,
      [RESERVE]: 6,
    });
  });

  it("caps the reserve at its maximum", () => {
    assert.equal(buildRestUpdate(makeActor({ reserve: 18 }), FULL_REST)[RESERVE], 20);
  });

  it("recovers a quarter of the pool while depleted", () => {
    assert.equal(buildRestUpdate(makeActor({ depleted: true }), FULL_REST)[POOL], 11);
  });

  it("recovers half of the pool while depleted under long-term care", () => {
    const options = { ...FULL_REST, longTermCare: true };
    assert.equal(buildRestUpdate(makeActor({ depleted: true }), options)[POOL], 16);
  });

  it("caps depleted recovery at the pool maximum", () => {
    assert.equal(buildRestUpdate(makeActor({ depleted: true, pool: 18 }), FULL_REST)[POOL], 20);
  });

  it("leaves pool and reserve alone when their recovery is off", () => {
    const options = { restoreDailyUses: false, restoreHealth: false };
    assert.deepEqual(buildRestUpdate(makeActor(), options), { [TEMP]: 0 });
  });

  it("ignores vehicles and actors without chakra data", () => {
    assert.equal(buildRestUpdate(makeActor({ type: "vehicle" }), FULL_REST), null);
    assert.equal(buildRestUpdate(makeActor({ flags: {} }), FULL_REST), null);
  });
});

const isObject = (value) => value && typeof value === "object" && !Array.isArray(value);
function mergeObject(target, source) {
  for (const [key, value] of Object.entries(source)) {
    if (isObject(value) && isObject(target[key])) mergeObject(target[key], value);
    else target[key] = value;
  }
  return target;
}
const healOperation = (hp = 12) => ({
  action: "update",
  documentName: "Actor",
  pack: null,
  updates: [{ _id: "actor1", system: { attributes: { hp: { value: hp } } } }],
});

describe("rest hooks", () => {
  const originals = {};
  let hooks;
  beforeEach(() => {
    for (const key of ["Hooks", "foundry"]) originals[key] = globalThis[key];
    hooks = {};
    globalThis.Hooks = { on: (name, fn) => (hooks[name] = fn) };
    globalThis.foundry = {
      utils: {
        mergeObject,
        expandObject: (flat) => {
          const out = {};
          for (const [path, value] of Object.entries(flat)) {
            const keys = path.split(".");
            const last = keys.pop();
            keys.reduce((node, key) => (node[key] ??= {}), out)[last] = value;
          }
          return out;
        },
      },
    };
    registerRestHook();
  });
  afterEach(() => {
    for (const [key, value] of Object.entries(originals)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  });

  it("adds chakra recovery to PF1e's own rest batch", () => {
    const actor = makeActor();
    const operations = [];
    assert.notEqual(hooks["pf1.rest.configure"](actor, FULL_REST, operations), false);
    assert.deepEqual(operations, [
      {
        action: "update",
        documentName: "Actor",
        pack: null,
        updates: [
          {
            _id: "actor1",
            flags: {
              "naruto-d20": { chakra: { pool: { temp: 0, value: 20 }, reserve: { value: 6 } } },
            },
          },
        ],
      },
    ]);
    assert.deepEqual(actor.updates, []);
  });

  it("takes the base actor's updates out of the batch and leaves the rest", () => {
    const itemOperation = { action: "update", documentName: "Item", updates: [{ _id: "actor1" }] };
    const other = { _id: "other", system: {} };
    const heal = healOperation();
    heal.updates.push(other, { _id: "actor1", system: { attributes: { wounds: 1 } } });
    const operations = [healOperation(5), itemOperation, heal];
    const taken = takeTokenActorUpdates(makeActor({ isToken: true }), operations);
    assert.deepEqual(taken, { system: { attributes: { hp: { value: 12 }, wounds: 1 } } });
    assert.deepEqual(operations, [itemOperation, { ...healOperation(), updates: [other] }]);
  });

  it("heals an unlinked token itself instead of its base actor", async () => {
    const actor = makeActor({ isToken: true });
    const operations = [healOperation()];
    await hooks["pf1.rest.configure"](actor, FULL_REST, operations);
    assert.deepEqual(operations, []);
    assert.deepEqual(actor.updates, [
      {
        system: { attributes: { hp: { value: 12 } } },
        flags: {
          "naruto-d20": { chakra: { pool: { temp: 0, value: 20 }, reserve: { value: 6 } } },
        },
      },
    ]);
  });

  it("recovers a token's chakra when PF1e has nothing else to update", async () => {
    // PF1e never calls pf1.rest when the batch is empty.
    const actor = makeActor({ isToken: true });
    const options = { restoreDailyUses: true, restoreHealth: false };
    await hooks["pf1.rest.configure"](actor, options, []);
    assert.equal(actor.updates[0].flags["naruto-d20"].chakra.pool.value, 20);
  });

  it("re-evaluates a token's conditions after its chakra was saved", async () => {
    const order = [];
    const actor = makeActor({
      isToken: true,
      effects: [{ id: "low", statuses: new Set(["lowReserves"]) }],
      update: async () => order.push("update"),
      setConditions: async () => order.push("conditions"),
    });
    const operations = [healOperation()];
    await hooks["pf1.rest.configure"](actor, FULL_REST, operations);
    await hooks["pf1.rest"](actor, FULL_REST, operations);
    assert.deepEqual(order, ["update", "conditions"]);
  });

  it("heals a token without chakra data too", async () => {
    const actor = makeActor({ isToken: true, flags: {} });
    await hooks["pf1.rest.configure"](actor, FULL_REST, [healOperation()]);
    assert.deepEqual(actor.updates, [{ system: { attributes: { hp: { value: 12 } } } }]);
  });

  it("leaves a linked actor's healing in PF1e's batch", () => {
    const actor = makeActor();
    const operations = [healOperation()];
    hooks["pf1.rest.configure"](actor, FULL_REST, operations);
    assert.deepEqual(operations[0], healOperation());
    assert.equal(operations.length, 2);
    assert.deepEqual(actor.updates, []);
  });

  it("does not update a linked actor twice", async () => {
    const actor = makeActor();
    await hooks["pf1.rest"](actor, FULL_REST, []);
    assert.deepEqual(
      actor.updates.filter((u) => POOL in u),
      [],
    );
  });
});
