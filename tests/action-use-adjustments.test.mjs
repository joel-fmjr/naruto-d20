import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyEmpowerDamage,
  applyTechniqueAttackAdjustments,
} from "../scripts/features/techniques/action-use-adjustments.mjs";

const makeActionUse = ({ action = {}, rollData = {} } = {}) => ({
  shared: { action: { damage: { parts: [] }, ...action }, rollData, damageBonus: [] },
});
const technique = (attackAdjustments) => ({ system: { attackAdjustments } });
const undo = (cleanup) => {
  for (const restore of cleanup.reverse()) restore();
};

describe("size and critical confirmation bonuses", () => {
  it("apply to the actor's and the weapon's size, and are undone", () => {
    const actionUse = makeActionUse({ rollData: { size: 4, item: { size: 3 } } });
    const cleanup = [];
    applyTechniqueAttackAdjustments(actionUse, technique({ sizeBonus: 2 }), cleanup);
    assert.deepEqual(actionUse.shared.rollData, { size: 6, item: { size: 5 } });
    undo(cleanup);
    assert.deepEqual(actionUse.shared.rollData, { size: 4, item: { size: 3 } });
  });

  it("add to a confirmation bonus the action already has, and give it back", () => {
    const actionUse = makeActionUse({ action: { critConfirmBonus: "1" } });
    const cleanup = [];
    applyTechniqueAttackAdjustments(actionUse, technique({ critConfirmBonus: " @cl " }), cleanup);
    assert.equal(actionUse.shared.action.critConfirmBonus, "1 + @cl");
    undo(cleanup);
    assert.equal(actionUse.shared.action.critConfirmBonus, "1");
  });

  it("leave no confirmation bonus behind on an action that had none", () => {
    const actionUse = makeActionUse();
    const cleanup = [];
    applyTechniqueAttackAdjustments(actionUse, technique({ critConfirmBonus: "4" }), cleanup);
    assert.equal(actionUse.shared.action.critConfirmBonus, "4");
    undo(cleanup);
    assert.equal("critConfirmBonus" in actionUse.shared.action, false);
  });

  it("change nothing on a technique without them", () => {
    const actionUse = makeActionUse({ rollData: { size: 4 } });
    const cleanup = [];
    applyTechniqueAttackAdjustments(actionUse, { system: {} }, cleanup);
    assert.deepEqual([actionUse.shared.rollData, cleanup], [{ size: 4 }, []]);
  });
});

describe("Empower damage", () => {
  const empower = { steps: 2, damageFormula: "2d6[Empower]", damageTypes: ["fire"] };

  it("is a damage part of its own when typed, removed afterwards", () => {
    const weapon = { formula: "1d8", types: ["slashing"] };
    const actionUse = makeActionUse({ action: { damage: { parts: [weapon] } } });
    const cleanup = [];
    applyEmpowerDamage(actionUse, empower, cleanup);
    assert.deepEqual(actionUse.shared.action.damage.parts, [
      weapon,
      { formula: "2d6[Empower]", types: ["fire"] },
    ]);
    undo(cleanup);
    assert.deepEqual(actionUse.shared.action.damage.parts, [weapon]);
  });

  it("is a flat damage bonus when it has no type", () => {
    const actionUse = makeActionUse();
    applyEmpowerDamage(actionUse, { ...empower, damageTypes: [] }, []);
    assert.deepEqual(actionUse.shared.damageBonus, ["2d6[Empower]"]);
    assert.deepEqual(actionUse.shared.action.damage.parts, []);
  });

  it("is nothing without steps", () => {
    const actionUse = makeActionUse();
    for (const none of [null, { ...empower, steps: 0 }]) applyEmpowerDamage(actionUse, none, []);
    assert.deepEqual(actionUse.shared.damageBonus, []);
    assert.deepEqual(actionUse.shared.action.damage.parts, []);
  });
});
