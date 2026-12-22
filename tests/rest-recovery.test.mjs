import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import { buildRestUpdate } from "../scripts/features/chakra/rest-recovery.mjs";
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

describe("rest hooks", () => {
  const originals = {};
  let hooks;
  beforeEach(() => {
    for (const key of ["Hooks", "foundry"]) originals[key] = globalThis[key];
    hooks = {};
    globalThis.Hooks = { on: (name, fn) => (hooks[name] = fn) };
    globalThis.foundry = {
      utils: {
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

  it("updates an unlinked token itself instead of its base actor", async () => {
    const actor = makeActor({ isToken: true });
    const operations = [];
    hooks["pf1.rest.configure"](actor, FULL_REST, operations);
    assert.deepEqual(operations, []);
    await hooks["pf1.rest"](actor, FULL_REST, operations);
    assert.equal(actor.updates[0][POOL], 20);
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
