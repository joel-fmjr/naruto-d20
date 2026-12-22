import { TECHNIQUE_ITEM_TYPE } from "../../../core/constants.mjs";

// Action types that are genuine melee attacks; only these may receive "All Melee Damage".
const MELEE_ACTION_TYPES = new Set(["mwak", "msak", "mcman"]);

/**
 * PF1e's `ItemAction#damageSources` adds the `mdamage` ("Adjust All Melee Damage") context
 * to every action that is not ranged — including saves, spell saves and "other" actions.
 * An area Ninjutsu such as Denpo no Jutsu is therefore buffed by melee-only bonuses
 * (a Rapid Precision change, a stance's melee damage, …).
 *
 * For technique actions that are not melee attacks, drop `mdamage` changes from the
 * damage roll. Generic `damage` changes are left untouched.
 */
export function stripMeleeDamageFromNonMeleeTechnique(action, changes) {
  if (action?.item?.type !== TECHNIQUE_ITEM_TYPE || !Array.isArray(changes)) return;
  if (MELEE_ACTION_TYPES.has(action.actionType)) return;

  for (let i = changes.length - 1; i >= 0; i--) {
    if (changes[i]?.target === "mdamage") changes.splice(i, 1);
  }
}

export function registerMeleeDamageScope() {
  Hooks.on("pf1.action.damage.configure", (action, _options, { changes }) =>
    stripMeleeDamageFromNonMeleeTechnique(action, changes),
  );
}
