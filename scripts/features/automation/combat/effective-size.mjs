import { TECHNIQUE_ITEM_TYPE } from "../../../core/constants.mjs";

/**
 * Boolean item flag (`system.flags.boolean`) a buff carries to make its owner's weapon attacks
 * deal damage as though the weapon were one size larger (e.g. Helm Splitter Stance).
 */
export const EFFECTIVE_SIZE_FLAG = "naruto-d20-effective-size";

const WEAPON_ITEM_TYPES = new Set(["weapon", TECHNIQUE_ITEM_TYPE]);

/** Single-target melee weapon attacks only: no area/template actions, no spells or saves. */
export function qualifiesForEffectiveSize(action) {
  if (!action || action.actionType !== "mwak") return false;
  if (!WEAPON_ITEM_TYPES.has(action.item?.type)) return false;
  return !action.area;
}

/**
 * Raise `sizeRoll` scaling by one step for this use, the way PF1e applies a conditional
 * with target "size" (action-use.mjs adds to both `rollData.size` and `rollData.item.size`).
 * Only the damage formula's size scaling changes — the actor's real size is untouched.
 */
export function applyEffectiveSize(actionUse) {
  const action = actionUse?.shared?.action;
  const rollData = actionUse?.shared?.rollData;
  if (!rollData || !qualifiesForEffectiveSize(action)) return;
  if (!action.actor?.itemFlags?.boolean?.[EFFECTIVE_SIZE_FLAG]) return;

  rollData.size += 1;
  if (rollData.item) rollData.item.size += 1;
}

export function registerEffectiveSize() {
  Hooks.on("pf1CreateActionUse", applyEffectiveSize);
}
