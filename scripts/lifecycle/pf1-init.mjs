import {
  registerBuffTargets,
  registerScriptCallCategories,
  registerWeaponConfig,
  sortBuffTargets,
} from "../core/pf1-config.mjs";
import { runSteps } from "../core/run-steps.mjs";
import { registerNarutoSkills } from "../features/actor-stats/skills.mjs";
import { installTechniqueSaveDCPatch } from "../features/techniques/save-dc.mjs";
import { installTechniqueRollDataPatch } from "../features/techniques/rolldata.mjs";
import { installTechniqueRangePatch } from "../features/techniques/range.mjs";
import { registerStrengthRankCombat } from "../features/automation/combat/strength-rank-combat.mjs";
import { registerSpeedRankAttack } from "../features/automation/combat/speed-rank-attack.mjs";
import { registerAttackNoManeuver } from "../features/automation/combat/attack-no-maneuver.mjs";
import { registerChakraConditions } from "../features/chakra/conditions.mjs";
import { registerTrainingWeightCarryPatch } from "../features/automation/training/weight-carry.mjs";

export function registerPf1InitHook() {
  Hooks.once("pf1.init", () => {
    runSteps("pf1.init", {
      buffTargets: () => registerBuffTargets(pf1.config),
      weaponConfig: () => registerWeaponConfig(pf1.config),
      skills: registerNarutoSkills,
      scriptCallCategories: () => registerScriptCallCategories(pf1.registry.scriptCalls),
      techniqueSaveDC: installTechniqueSaveDCPatch,
      techniqueRollData: installTechniqueRollDataPatch,
      techniqueRange: installTechniqueRangePatch,
      strengthRankCombat: registerStrengthRankCombat,
      speedRankAttack: registerSpeedRankAttack,
      attackNoManeuver: registerAttackNoManeuver,
      chakraConditions: registerChakraConditions,
      trainingWeightCarry: registerTrainingWeightCarryPatch,
    });
  });

  Hooks.once("i18nInit", () => {
    runSteps("i18nInit", {
      buffTargetOrder: () =>
        sortBuffTargets(pf1.config, (key) => game.i18n.localize(key), game.i18n.lang),
    });
  });
}
