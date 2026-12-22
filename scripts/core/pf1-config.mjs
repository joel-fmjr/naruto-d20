import { TECHNIQUE_ITEM_TYPE } from "./constants.mjs";
import { BUFF_TARGETS } from "./flag-paths.mjs";

const CATEGORY_SORT_BASE = { chakra: 90000, technique: 91000 };

const WEAPON_SUBTYPES = Object.freeze({
  light: "PF1.WeaponSubtypes.light",
  "1h": "PF1.WeaponSubtypes.1h",
  "2h": "PF1.WeaponSubtypes.2h",
  ranged: "PF1.WeaponSubtypes.ranged",
});

/**
 * Register this module's buff targets. Runs in `pf1.init`, before translations
 * load, so labels stay raw keys; `sortBuffTargets` orders them in `i18nInit`.
 */
export function registerBuffTargets(config) {
  config.buffTargetCategories.chakra = { label: "Chakra" };
  config.buffTargetCategories.technique = { label: "NarutoD20.BuffTargets.Category" };
  for (const [key, entry] of Object.entries(BUFF_TARGETS)) {
    const category = entry.category ?? "chakra";
    config.buffTargets[key] = {
      label: entry.label,
      category,
      sort: CATEGORY_SORT_BASE[category],
    };
  }
}

/** Order this module's buff targets by localized label within each category. */
export function sortBuffTargets(config, localize, lang) {
  for (const [category, base] of Object.entries(CATEGORY_SORT_BASE)) {
    Object.keys(BUFF_TARGETS)
      .map((key) => config.buffTargets[key])
      .filter((target) => target?.category === category)
      .sort((a, b) => localize(a.label).localeCompare(localize(b.label), lang))
      .forEach((target, index) => {
        target.sort = base + index;
      });
  }
}

/**
 * Register the bonus types our feats use. PF1e 11 accepted any type; PF1e 12
 * drops a change whose type is not listed.
 */
export function registerBonusTypes(config) {
  for (const type of ["feat", "synergy", "aptitude"]) {
    config.bonusTypes[type] = `NarutoD20.BonusTypes.${type}`;
  }
}

export function registerWeaponConfig(config) {
  config.weaponGroups.ninWeapons = "Nin Weapons";
  for (const key of ["ninWeapons", "archaicWeapons", "exoticWeapons"]) {
    config.weaponProficiencies[key] = `NarutoD20.WeaponProficiency.${key}`;
    config.weaponTypes[key] = { _label: `NarutoD20.WeaponType.${key}`, ...WEAPON_SUBTYPES };
  }
}

/** Let techniques own "use" and "postUse" script calls. */
export function registerScriptCallCategories(registry) {
  for (const id of ["use", "postUse"]) registry.get(id)?.itemTypes.add(TECHNIQUE_ITEM_TYPE);
}
