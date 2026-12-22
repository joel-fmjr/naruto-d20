import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ensureChangeOverride, onChangeTargets } from "../scripts/core/change-targets.mjs";
import { BUFF_TARGETS } from "../scripts/core/flag-paths.mjs";
import { buildTapReservesBonusParts } from "../scripts/features/chakra/bonus-sources.mjs";
import { registerActorDataHooks } from "../scripts/lifecycle/actor-data.mjs";

const POOL = "flags.naruto-d20.chakra.pool.maxBonus";
const makeActor = () => ({ changeOverrides: Object.create(null) });

function withPf1(fn) {
  const original = globalThis.pf1;
  globalThis.pf1 = { config: { bonusTypes: { untyped: "Untyped", enh: "Enhancement" } } };
  try {
    return fn();
  } finally {
    if (original === undefined) delete globalThis.pf1;
    else globalThis.pf1 = original;
  }
}

describe("change targets", () => {
  it("adds the flag path and an override PF1e can write to", () =>
    withPf1(() => {
      const actor = makeActor();
      const results = [];
      onChangeTargets("chakraPool", results, { actor });
      assert.deepEqual(results, [POOL]);
      assert.deepEqual(Object.keys(actor.changeOverrides[POOL].add), ["untyped", "enh"]);
      assert.deepEqual(actor.changeOverrides[POOL].add.untyped, { value: null, sources: [] });
      assert.deepEqual(actor.changeOverrides[POOL].set.enh, { value: null, sources: [] });
    }));

  it("ignores targets that are not ours", () =>
    withPf1(() => {
      const actor = makeActor();
      const results = ["system.attributes.ac.normal.total"];
      onChangeTargets("ac", results, { actor });
      assert.deepEqual(results, ["system.attributes.ac.normal.total"]);
      assert.deepEqual(Object.keys(actor.changeOverrides), []);
    }));

  it("keeps the value already accumulated by an earlier change", () =>
    withPf1(() => {
      const actor = makeActor();
      onChangeTargets("chakraPool", [], { actor });
      actor.changeOverrides[POOL].add.untyped.value = 5;
      onChangeTargets("chakraPool", [], { actor });
      assert.equal(actor.changeOverrides[POOL].add.untyped.value, 5);
    }));

  it("covers all 30 module targets", () =>
    withPf1(() => {
      const actor = makeActor();
      for (const target of Object.keys(BUFF_TARGETS)) onChangeTargets(target, [], { actor });
      assert.equal(Object.keys(actor.changeOverrides).length, 30);
    }));

  it("does nothing before PF1e has prepared the override table", () => {
    const actor = {};
    ensureChangeOverride(actor, POOL, ["untyped"]);
    assert.equal(actor.changeOverrides, undefined);
  });

  it("wires the v12 actor hooks and no legacy ones", () => {
    const original = globalThis.Hooks;
    const names = [];
    globalThis.Hooks = { on: (name) => names.push(name) };
    try {
      registerActorDataHooks();
    } finally {
      if (original === undefined) delete globalThis.Hooks;
      else globalThis.Hooks = original;
    }
    assert.deepEqual(names.sort(), [
      "pf1.actor.prepareBaseData",
      "pf1.actor.prepareDerivedData",
      "pf1.change.targets",
    ]);
  });
});

describe("bonus source names", () => {
  it("lists each buff by name from PF1e's source details", () => {
    const requested = [];
    const actor = {
      flags: { "naruto-d20": { chakra: { tapReserves: { buffBonus: 3 } } } },
      getSourceDetails: (path) => {
        requested.push(path);
        return [
          { name: "Iron Will Buff", value: 4 },
          { name: "Curse", value: -1 },
          { name: "Weaker Buff", value: 2, disabled: true },
        ];
      },
    };
    assert.deepEqual(buildTapReservesBonusParts(actor), ["4[Iron Will Buff]", "-1[Curse]"]);
    assert.deepEqual(requested, ["flags.naruto-d20.chakra.tapReserves.buffBonus"]);
  });

  it("falls back to the total when a source has no numeric value", () => {
    const originalGame = globalThis.game;
    globalThis.game = { i18n: { localize: (key) => key } };
    try {
      const actor = {
        flags: { "naruto-d20": { chakra: { tapReserves: { buffBonus: 5 } } } },
        getSourceDetails: () => [{ name: "Fixed", value: "Set to 5" }],
      };
      assert.deepEqual(buildTapReservesBonusParts(actor), [
        "5[NarutoD20.BuffTargets.TapReserves]",
      ]);
    } finally {
      if (originalGame === undefined) delete globalThis.game;
      else globalThis.game = originalGame;
    }
  });
});
