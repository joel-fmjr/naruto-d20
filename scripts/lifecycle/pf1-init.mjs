import {
  registerBonusTypes,
  registerBuffTargets,
  registerScriptCallCategories,
  registerWeaponConfig,
  sortBuffTargets,
} from "../core/pf1-config.mjs";
import {
  guardSkillCache,
  keepCustomSkills,
  keepImplicitCriticals,
} from "../core/pf1-workarounds.mjs";
import { findMissingPf1Functions, warnMissingPf1Functions } from "../core/pf1-functions.mjs";
import { runSteps } from "../core/run-steps.mjs";
import { preselectSkillPreset, registerSkillPresets } from "../features/actor-stats/skills.mjs";
import { installTechniqueSaveDCPatch } from "../features/techniques/save-dc.mjs";
import { registerTechniqueRollData } from "../features/techniques/rolldata.mjs";
import { installTechniqueRangePatch } from "../features/techniques/range.mjs";
import { registerStrengthRankCombat } from "../features/automation/combat/strength-rank-combat.mjs";
import { registerSpeedRankAttack } from "../features/automation/combat/speed-rank-attack.mjs";
import { registerAttackNoManeuver } from "../features/automation/combat/attack-no-maneuver.mjs";
import { registerTrainingWeightCarryPatch } from "../features/automation/training/weight-carry.mjs";

export function registerPf1InitHook() {
  Hooks.once("pf1.init", () => {
    const missing = findMissingPf1Functions();
    Hooks.once("ready", () => warnMissingPf1Functions(missing));

    runSteps("pf1.init", {
      skillCacheGuard: () => guardSkillCache(pf1.utils.packs),
      implicitCriticals: () => keepImplicitCriticals(pf1.models.item.abstract.ActionItemModel),
      customSkills: () => keepCustomSkills(pf1.models.actor.abstract.BaseCharacterModel),
      buffTargets: () => registerBuffTargets(pf1.config),
      bonusTypes: () => registerBonusTypes(pf1.config),
      weaponConfig: () => registerWeaponConfig(pf1.config),
      skillPresets: () => registerSkillPresets(pf1.config),
      scriptCallCategories: () => registerScriptCallCategories(pf1.registry.scriptCalls),
      techniqueSaveDC: installTechniqueSaveDCPatch,
      techniqueRollData: registerTechniqueRollData,
      techniqueRange: installTechniqueRangePatch,
      strengthRankCombat: registerStrengthRankCombat,
      speedRankAttack: registerSpeedRankAttack,
      attackNoManeuver: registerAttackNoManeuver,
      trainingWeightCarry: registerTrainingWeightCarryPatch,
    });
  });

  Hooks.on("renderCampaignSetup", preselectSkillPreset);

  Hooks.once("i18nInit", () => {
    runSteps("i18nInit", {
      buffTargetOrder: () =>
        sortBuffTargets(pf1.config, (key) => game.i18n.localize(key), game.i18n.lang),
    });
  });
}
