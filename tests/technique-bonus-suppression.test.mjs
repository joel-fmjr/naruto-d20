import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { before, after, describe, it } from "node:test";

import { DamagePartModel, damagePart, readParts } from "./support/fake-pf1-action.mjs";

import {
  applyTechniqueElementDamageToActionUse,
  applyTechniqueBonusSuppressions,
  applyTechniqueWeaponAttackDamageParts,
  suppressMarkedDamageBonuses,
} from "../scripts/features/techniques/weapon-attack.mjs";
import { migrateLegacyWeaponAttack } from "../scripts/features/techniques/weapon-attack-migrate.mjs";

describe("weaponAttack suppressed bonuses migration", () => {
  it("splits the legacy csv into the two boolean fields", () => {
    const source = {
      flags: {
        dictionary: {
          "weaponAttack.mode": "selected",
          "weaponAttack.suppressedBonuses": "naturalAttack, abilityDamage",
        },
      },
    };
    migrateLegacyWeaponAttack(source);
    assert.equal(source.weaponAttack.suppressNaturalAttack, true);
    assert.equal(source.weaponAttack.suppressAbilityDamage, true);
  });
  it("ignores unknown suppression tokens", () => {
    const source = {
      flags: {
        dictionary: {
          "weaponAttack.mode": "selected",
          "weaponAttack.suppressedBonuses": "naturalAttack, bogus",
        },
      },
    };
    migrateLegacyWeaponAttack(source);
    assert.equal(source.weaponAttack.suppressNaturalAttack, true);
    assert.equal(source.weaponAttack.suppressAbilityDamage, false);
  });
});

describe("technique bonus suppression", () => {
  it("suppresses and restores ability damage without touching shared damage bonuses", () => {
    const actionUse = {
      shared: {
        action: { ability: { damage: "str", damageMult: 1 } },
        rollData: { action: { ability: { damage: "str", damageMult: 1 } } },
        damageBonus: ["2[General Damage]"],
      },
    };
    const cleanup = [];

    applyTechniqueBonusSuppressions(actionUse, ["abilityDamage"], cleanup);

    assert.equal(actionUse.shared.action.ability.damage, "");
    assert.equal(actionUse.shared.rollData.action.ability.damage, "");
    assert.deepEqual(actionUse.shared.damageBonus, ["2[General Damage]"]);

    for (const restore of cleanup.reverse()) restore();

    assert.equal(actionUse.shared.action.ability.damage, "str");
    assert.equal(actionUse.shared.rollData.action.ability.damage, "str");
  });

  it("suppresses and restores natural attack bonuses without touching shared attack bonuses", () => {
    const actionUse = {
      shared: {
        action: {
          attackBonus: "3[Natural Attack]",
          naturalAttack: { secondary: { attackBonus: "-5", damageMult: 0.5 } },
        },
        rollData: {
          action: {
            attackBonus: "3[Natural Attack]",
            naturalAttack: { secondary: { attackBonus: "-5", damageMult: 0.5 } },
          },
        },
        attackBonus: ["2[Flanking]", "2[Charge]"],
      },
    };
    const cleanup = [];

    applyTechniqueBonusSuppressions(actionUse, ["naturalAttack"], cleanup);

    assert.equal(actionUse.shared.action.attackBonus, "");
    assert.equal(actionUse.shared.rollData.action.attackBonus, "");
    assert.equal(actionUse.shared.action.naturalAttack.secondary.attackBonus, "0");
    assert.equal(actionUse.shared.rollData.action.naturalAttack.secondary.attackBonus, "0");
    assert.deepEqual(actionUse.shared.attackBonus, ["2[Flanking]", "2[Charge]"]);

    for (const restore of cleanup.reverse()) restore();

    assert.equal(actionUse.shared.action.attackBonus, "3[Natural Attack]");
    assert.equal(actionUse.shared.rollData.action.attackBonus, "3[Natural Attack]");
    assert.equal(actionUse.shared.action.naturalAttack.secondary.attackBonus, "-5");
    assert.equal(actionUse.shared.rollData.action.naturalAttack.secondary.attackBonus, "-5");
  });

  it("suppresses and restores natural attack roll context changes", () => {
    const calls = [];
    const item = {
      subType: "natural",
      getContextChanges(contexts) {
        calls.push([...contexts]);
        return contexts.map((context) => ({ context }));
      },
    };
    const action = {
      actionType: "mwak",
      item,
      attackBonus: "",
      naturalAttack: { primary: true, secondary: { attackBonus: "-5" } },
      get attackSources() {
        const contexts = ["~attackCore", "mattack"];
        if (this.item.subType === "natural") contexts.push("nattack");
        return this.item.getContextChanges(contexts);
      },
    };
    const actionUse = {
      shared: {
        action,
        rollData: { action },
        attackBonus: ["2[Flanking]"],
      },
    };
    const cleanup = [];

    applyTechniqueBonusSuppressions(actionUse, ["naturalAttack"], cleanup);

    assert.deepEqual(action.attackSources, [{ context: "~attackCore" }, { context: "mattack" }]);
    assert.deepEqual(calls[0], ["~attackCore", "mattack"]);

    for (const restore of cleanup.reverse()) restore();

    assert.deepEqual(action.attackSources, [
      { context: "~attackCore" },
      { context: "mattack" },
      { context: "nattack" },
    ]);
    assert.deepEqual(calls[1], ["~attackCore", "mattack", "nattack"]);
  });
});

describe("technique damage parts on an action", () => {
  let originalPf1;
  before(() => {
    originalPf1 = globalThis.pf1;
    globalThis.pf1 = { models: { action: { DamagePartModel } } };
  });
  after(() => {
    globalThis.pf1 = originalPf1;
  });

  const setup = (...parts) => {
    const action = { damage: { parts, nonCritParts: [] } };
    return { action, actionUse: { shared: { action, rollData: { action }, damageBonus: [] } } };
  };
  const undo = (cleanup) => cleanup.reverse().forEach((restore) => restore());

  it("appends typed normal and non-critical parts and restores them", () => {
    const { action, actionUse } = setup(damagePart("1d6", "bludgeoning"));
    const cleanup = [];
    applyTechniqueWeaponAttackDamageParts(
      actionUse,
      {
        damageParts: [{ formula: "2", types: ["cold"] }],
        nonCritDamageParts: [{ formula: "1d4", types: ["electricity"] }],
      },
      cleanup,
    );
    assert.deepEqual(readParts(action.damage.parts), ["1d6:bludgeoning", "2:cold"]);
    assert.deepEqual(readParts(action.damage.nonCritParts), ["1d4:electric"]);
    assert.deepEqual(actionUse.shared.damageBonus, []);

    undo(cleanup);
    assert.deepEqual(readParts(action.damage.parts), ["1d6:bludgeoning"]);
    assert.deepEqual(action.damage.nonCritParts, []);
  });

  it("inherits the selected weapon damage type for untyped additive parts", () => {
    const { action, actionUse } = setup(damagePart("1d8", "slashing"));
    applyTechniqueWeaponAttackDamageParts(actionUse, {
      damageMode: "add",
      damageParts: [{ formula: "2d6", types: "Undefined" }],
      nonCritDamageParts: [{ formula: "1", types: "Undefined" }],
    });
    assert.deepEqual(readParts(action.damage.parts), ["1d8:slashing", "2d6:slashing"]);
    assert.deepEqual(readParts(action.damage.nonCritParts), ["1:slashing"]);
  });

  it("applies one or two selected elements and restores the parts", () => {
    for (const [elements, expected] of [
      [["fire"], ["2d6:fire"]],
      [
        ["fire", "cold"],
        ["1d6:fire", "1d6:cold"],
      ],
    ]) {
      const { action, actionUse } = setup(damagePart("2d6"));
      const cleanup = [];
      applyTechniqueElementDamageToActionUse(actionUse, elements, cleanup);
      assert.deepEqual(readParts(action.damage.parts), expected);
      undo(cleanup);
      assert.deepEqual(readParts(action.damage.parts), ["2d6:"]);
    }
  });
});

describe("Amatsu no Karada source data", () => {
  it("delegates to unarmed attacks and suppresses natural attack and ability damage bonuses", () => {
    const amatsu = JSON.parse(
      readFileSync(
        "packs/_source/techniques/AMATSU_NO_KARADA__HEAVENLY_BODY__Eg83TQOvnreI9eeo.json",
        "utf8",
      ),
    );
    const wa = amatsu.system.weaponAttack;
    const [action] = Object.values(amatsu.system.actions);

    assert.equal(wa.enabled, true);
    assert.equal(wa.filter, "unarmedOnly");
    assert.equal(wa.damageMode, "replace");
    assert.equal(wa.suppressNaturalAttack, true);
    assert.equal(wa.suppressAbilityDamage, true);
    assert.equal(action.ability.attack, "dex");
    assert.equal(action.ability.damage, "");
  });
});

describe("suppress damage bonuses", () => {
  it("empties damage changes only for a marked action and restores on cleanup", () => {
    const action = { ability: {} };
    const cleanup = [];
    applyTechniqueBonusSuppressions(
      { shared: { action, rollData: { action } } },
      ["damageBonuses"],
      cleanup,
    );

    const marked = [{ id: 1 }, { id: 2 }];
    suppressMarkedDamageBonuses(action, marked);
    assert.equal(marked.length, 0);

    for (const fn of cleanup) fn();
    const unmarked = [{ id: 1 }];
    suppressMarkedDamageBonuses(action, unmarked);
    assert.equal(unmarked.length, 1);
  });
});

describe("suppress damage bonuses keeps Strength Rank with Strength", () => {
  const rankChange = { target: "strRankCombat", formula: "3", parent: null };
  const makeAction = (damageAbility) => ({
    actionType: "mwak",
    ability: { damage: damageAbility },
    item: { actor: { changes: [rankChange, { target: "damage", formula: "9" }] } },
  });

  it("re-injects Strength Rank when damage uses Strength", () => {
    const action = makeAction("str");
    applyTechniqueBonusSuppressions(
      { shared: { action, rollData: { action } } },
      ["damageBonuses"],
      [],
    );
    const changes = [{ target: "damage", formula: "9" }];
    suppressMarkedDamageBonuses(action, changes, { action, ablMult: 1 });
    assert.equal(changes.length, 1);
    assert.equal(changes[0].target, "damage");
    assert.equal(changes[0].value, 3);
  });

  it("injects nothing when the technique damage has no Strength", () => {
    const action = makeAction("");
    applyTechniqueBonusSuppressions(
      { shared: { action, rollData: { action } } },
      ["damageBonuses"],
      [],
    );
    const changes = [{ target: "damage", formula: "9" }];
    suppressMarkedDamageBonuses(action, changes, { action, ablMult: 1 });
    assert.equal(changes.length, 0);
  });
});
