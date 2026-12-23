import { createDamagePart } from "./weapon-attack-damage-parts.mjs";

/**
 * Changes a technique makes to the action being used, with or without a weapon.
 * Each one pushes what undoes it onto `cleanup`.
 */

/** Everything a technique may change on the action itself. */
const ACTION_FIELDS = [
  "ability",
  "attackBonus",
  "critConfirmBonus",
  "damage",
  "extraAttacks",
  "naturalAttack",
  "notes",
  "range",
  "save",
  "target",
  "touch",
];

/**
 * Run `change`, which alters the action, and keep its result until cleanup.
 *
 * On Foundry 14 any update of the actor or of one of its items makes PF1e fill the
 * live action again from its stored data. That may happen while the attack dialog
 * is open, or when ammunition is spent before the card is written.
 */
export function keepActionChanges(action, change, cleanup) {
  const read = () =>
    Object.fromEntries(
      ACTION_FIELDS.filter((key) => key in action).map((key) => [key, action[key]]),
    );
  const own = Object.getOwnPropertyDescriptor(action, "prepareData");
  const prepareData = action.prepareData;
  let rebuilt = null;

  // First in, last out: by then the other steps have put back the values from before a rebuild.
  cleanup.push(() => {
    if (own) Object.defineProperty(action, "prepareData", own);
    else delete action.prepareData;
    if (rebuilt) Object.assign(action, rebuilt);
  });
  change();
  const changed = read();
  action.prepareData = function (...args) {
    prepareData?.apply(this, args);
    rebuilt = read();
    Object.assign(this, changed);
  };
}

export function getTechniqueAttackAdjustments(technique) {
  const raw = technique.system?.attackAdjustments ?? {};
  return {
    sizeBonus: Number(raw.sizeBonus ?? 0) || 0,
    critConfirmBonus: String(raw.critConfirmBonus ?? "").trim(),
  };
}

/** Size and critical confirmation bonuses. */
export function applyTechniqueAttackAdjustments(actionUse, technique, cleanup) {
  const { sizeBonus, critConfirmBonus } = getTechniqueAttackAdjustments(technique);
  if (!sizeBonus && !critConfirmBonus) return;

  if (critConfirmBonus) {
    const previous = actionUse.shared.action.critConfirmBonus;
    actionUse.shared.action.critConfirmBonus = previous
      ? `${previous} + ${critConfirmBonus}`
      : critConfirmBonus;
    cleanup.push(() => {
      actionUse.shared.action.critConfirmBonus = previous;
    });
  }

  if (sizeBonus) {
    const rollData = actionUse.shared.rollData;
    const previousSize = rollData.size;
    const itemSize = rollData.item?.size;
    rollData.size = (Number(previousSize) || 0) + sizeBonus;
    if (Number.isFinite(itemSize)) rollData.item.size = itemSize + sizeBonus;
    cleanup.push(() => {
      rollData.size = previousSize;
      if (Number.isFinite(itemSize)) rollData.item.size = itemSize;
    });
  }
}

/** The damage bought with extra chakra: a part of its own if typed, else added to the first. */
export function applyEmpowerDamage(actionUse, empower, cleanup) {
  if (!empower?.steps || !empower.damageFormula) return;

  if (!empower.damageTypes?.length) {
    actionUse.shared.damageBonus.push(empower.damageFormula);
    return;
  }

  const { damage } = actionUse.shared.action;
  const previous = damage.parts;
  damage.parts = [
    ...(previous ?? []),
    createDamagePart({ formula: empower.damageFormula, types: empower.damageTypes }),
  ];
  cleanup.push(() => {
    damage.parts = previous;
  });
}
