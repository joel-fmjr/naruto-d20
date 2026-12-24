/**
 * Changes a technique makes to the action being used, with or without a weapon.
 * Each one pushes what undoes it onto `cleanup`.
 */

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
      if (previous) actionUse.shared.action.critConfirmBonus = previous;
      else delete actionUse.shared.action.critConfirmBonus;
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

/** The damage bought with extra chakra: a part of its own if typed, else a flat bonus. */
export function applyEmpowerDamage(actionUse, empower, cleanup) {
  if (!empower?.steps || !empower.damageFormula) return;

  if (empower.damageTypes?.length) {
    const parts = (actionUse.shared.action.damage.parts ??= []);
    const originalLength = parts.length;
    parts.push({ formula: empower.damageFormula, types: [...empower.damageTypes] });
    cleanup.push(() => parts.splice(originalLength, 1));
  } else {
    actionUse.shared.damageBonus.push(empower.damageFormula);
  }
}
