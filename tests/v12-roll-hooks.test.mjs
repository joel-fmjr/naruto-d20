import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, it } from "node:test";

import "./support/fake-applications.mjs";
import {
  clearPendingCastElements,
  registerElementDamage,
  setPendingCastElements,
} from "../scripts/features/automation/maintenance/element-damage.mjs";
import {
  markTechniqueDamageTransform,
  registerTechniqueDamageTransforms,
} from "../scripts/features/automation/combat/damage-transform.mjs";
import { registerMeleeDamageScope } from "../scripts/features/automation/combat/melee-damage-scope.mjs";
import { registerEffectiveSize } from "../scripts/features/automation/combat/effective-size.mjs";
import { registerAttackNoManeuver } from "../scripts/features/automation/combat/attack-no-maneuver.mjs";
import { registerSpeedRankAttack } from "../scripts/features/automation/combat/speed-rank-attack.mjs";
import { registerStrengthRankCombat } from "../scripts/features/automation/combat/strength-rank-combat.mjs";
import { registerDamageBonusSuppression } from "../scripts/features/techniques/weapon-attack.mjs";

const DAMAGE = "pf1.action.damage.configure";
const ATTACK = "pf1.action.attack.configure";

describe("PF1e 12's roll hooks", () => {
  const originals = {};
  let hooks;
  beforeEach(() => {
    for (const key of ["Hooks", "game", "CONFIG", "pf1", "libWrapper"])
      originals[key] = globalThis[key];
    hooks = {};
    globalThis.Hooks = { on: (name, fn) => (hooks[name] ??= []).push(fn) };
    globalThis.game = { i18n: { localize: (key) => key } };
    globalThis.CONFIG = { PF1: { buffTargets: {} } };
    globalThis.pf1 = { models: { components: { Action: class {} } } };
    delete globalThis.libWrapper;
  });
  afterEach(() => {
    for (const [key, value] of Object.entries(originals)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  });

  const damageRoll = (action, { rollData = {}, parts = [], changes = [] } = {}) => {
    for (const hook of hooks[DAMAGE] ?? []) hook(action, {}, { rollData, parts, changes });
    return { parts, changes };
  };
  const attackRoll = (action, { rollData = {}, changes = [] } = {}) => {
    for (const hook of hooks[ATTACK] ?? [])
      hook(action, {}, {}, { rollData, parts: [], changes, options: {} });
    return changes;
  };
  const damage = (base, ...types) => ({
    base,
    extra: [],
    damageType: new Set(types),
    type: "normal",
  });

  it("types a stance's damage with the elements chosen for it", () => {
    registerElementDamage();
    const actor = { id: "a", items: [] };
    const item = {
      id: "t",
      actor,
      system: { automation: { maintenance: { enabled: true, element: true } } },
    };
    setPendingCastElements(actor, item, ["fire", "cold"]);
    const { parts } = damageRoll({ item }, { parts: [damage("2d6")] });
    clearPendingCastElements(actor, item);
    assert.deepEqual(
      parts.map(({ base, damageType }) => [base, [...damageType]]),
      [
        ["1d6", ["fire"]],
        ["1d6", ["cold"]],
      ],
    );
  });

  it("converts a technique's damage type", () => {
    registerTechniqueDamageTransforms();
    const action = {};
    markTechniqueDamageTransform(
      { shared: { action } },
      { enabled: true, multiplier: 1, damageType: "piercing" },
    );
    const { parts } = damageRoll(action, { parts: [damage("1d8", "slashing")] });
    assert.deepEqual(parts[0].damageType, ["piercing"]);
  });

  it("repeats a multiplied technique's damage through PF1e 12's Action", async () => {
    let rolls = 0;
    // Patched once per session, so this is the class the previous test left patched.
    const { Action } = globalThis.pf1.models.components;
    Action.prototype.rollDamage = async () => [`roll${++rolls}`];
    const { registerTechniqueDamageTransforms: register } =
      await import("../scripts/features/automation/combat/damage-transform.mjs?fresh");
    register();
    const action = new Action();
    markTechniqueDamageTransform({ shared: { action } }, { enabled: true, multiplier: 2 });
    assert.deepEqual(await action.rollDamage({ critical: false }), ["roll1", "roll2"]);
    assert.deepEqual(await action.rollDamage({ critical: true }), ["roll3"]);
  });

  it("keeps melee bonuses off a technique that is not a melee attack", () => {
    registerMeleeDamageScope();
    const action = { actionType: "save", item: { type: "naruto-d20.technique" } };
    const { changes } = damageRoll(action, {
      changes: [{ target: "mdamage" }, { target: "damage" }],
    });
    assert.deepEqual(changes, [{ target: "damage" }]);
  });

  it("drops damage bonuses from a technique that suppresses them", () => {
    registerDamageBonusSuppression();
    const action = { __narutoD20SuppressDamageBonuses: true, item: { actor: {} } };
    assert.deepEqual(damageRoll(action, { changes: [{ target: "damage" }] }).changes, []);
  });

  it("adds the rank bonuses to attack and damage, but not to maneuvers", () => {
    registerAttackNoManeuver();
    registerSpeedRankAttack();
    registerStrengthRankCombat();
    const changes = [
      { target: "attackNoManeuver", formula: "1" },
      { target: "speedRankAttack", formula: "2" },
      { target: "strRankCombat", formula: "3" },
    ];
    const action = {
      actionType: "mwak",
      ability: { attack: "str", damage: "str" },
      item: { actor: { changes } },
    };
    const values = (list) => list.map(({ target, value }) => [target, value]);
    assert.deepEqual(values(attackRoll(action)), [
      ["attack", 1],
      ["attack", 2],
      ["attack", 3],
    ]);
    // ×1.5 in two hands, rounded down.
    const rolled = damageRoll(action, { rollData: { ablMult: 1.5 } });
    assert.deepEqual(values(rolled.changes), [["damage", 4]]);
    assert.deepEqual(attackRoll({ ...action, actionType: "mcman" }), []);
  });

  it("resolves a rank formula with the buff item's roll data, where our values are", () => {
    registerStrengthRankCombat();
    globalThis.pf1.dice = {
      RollPF: { safeRollSync: (_formula, data) => ({ total: data.item?.strRank?.combat ?? 0 }) },
    };
    // `parent` is the item's data model: its own getRollData never runs pf1.rollData.
    const change = {
      target: "strRankCombat",
      formula: "@item.strRank.combat",
      parent: { getRollData: () => ({ item: {} }) },
      document: { getRollData: () => ({ item: { strRank: { combat: 3 } } }) },
    };
    const action = {
      actionType: "mwak",
      ability: { attack: "str" },
      item: { actor: { changes: [change] } },
    };
    assert.equal(attackRoll(action)[0]?.value, 3);
  });

  it("gives a charge its AC penalty once the attack is finished", async () => {
    const { registerChargeDefensePenalty } =
      await import("../scripts/features/automation/combat/charge-defense.mjs");
    globalThis.game.time = { worldTime: 60 };
    globalThis.foundry.utils ??= {};
    globalThis.foundry.utils.randomID = () => "abcd1234";
    registerChargeDefensePenalty();
    const created = [];
    const actor = {
      isOwner: true,
      items: [],
      createEmbeddedDocuments: async (_type, data) => created.push(...data),
    };
    const use = (charge) => ({
      actor,
      action: { hasAttack: true },
      shared: { config: { charge } },
    });
    const [finished] = hooks["pf1.action.finished"];
    await finished(use(undefined));
    assert.equal(created.length, 0);
    await finished(use(true));
    const [{ system }] = created;
    // PF1e 12 keeps changes by ID; as a list they would only load as unsaved old data.
    assert.deepEqual(system.changes, {
      abcd1234: { _id: "abcd1234", type: "untyped", target: "ac", formula: "-2" },
    });
    assert.deepEqual(system.duration, { units: "round", value: "1", end: "turnStart" });
  });

  it("scales a flagged weapon as one size larger", () => {
    registerEffectiveSize();
    const rollData = { size: 4, item: { size: 4 } };
    const action = {
      actionType: "mwak",
      item: { type: "weapon" },
      actor: { itemFlags: { boolean: { "naruto-d20-effective-size": {} } } },
    };
    hooks["pf1.action.init"][0]({ shared: { action, rollData } });
    assert.deepEqual(rollData, { size: 5, item: { size: 5 } });
  });
});

it("no script listens to a hook or class PF1e 12 deprecated", () => {
  const found = [];
  for (const file of readdirSync("scripts", { recursive: true })) {
    if (!file.endsWith(".mjs")) continue;
    const text = readFileSync(`scripts/${file}`, "utf8");
    for (const [match] of text.matchAll(
      /Hooks\.\w+\(\s*"pf1[A-Z]\w*"|pf1\.components\.(ItemAction|ItemChange)\b/g,
    ))
      found.push(`${file}: ${match}`);
  }
  assert.deepEqual(found, []);
});
