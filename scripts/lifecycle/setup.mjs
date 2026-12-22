import { MODULE_ID } from "../core/constants.mjs";
import { runSteps } from "../core/run-steps.mjs";
import { buildPublicApi } from "../core/public-api.mjs";
import {
  installChakraTabPatch,
  installSynckitHeaderButton,
  installTechniqueGetChatDataPatch,
  installTechniqueGetDescriptionPatch,
} from "../ui/render-patch.mjs";
import { registerLearnCheckListeners } from "../ui/learn-checks.mjs";
import { registerLearnCardContextMenu } from "../features/techniques/learn.mjs";
import { registerMasterCardContextMenu } from "../features/techniques/master.mjs";
import { registerNarutoRollContextMenu } from "../features/chat/rerolls.mjs";
import { registerTechniqueListListeners } from "../features/techniques/list.mjs";
import { installTechniqueUseRoutingPatch } from "../features/techniques/use-routing.mjs";
import {
  registerSummaryStats,
  registerActorSettings,
} from "../features/actor-stats/summary-stats.mjs";
import { suppressMarkedDamageBonuses } from "../features/techniques/weapon-attack.mjs";
import { registerFeatListListeners } from "../ui/feat-list.mjs";
import { registerFeatGrantDeletion } from "../automation/feat-grants.mjs";
import {
  registerOccupationAutoApply,
  registerOccupationAutoRevert,
} from "../features/automation/occupations/grants.mjs";
import { registerChargeDefensePenalty } from "../features/automation/combat/charge-defense.mjs";
import { registerTechniqueDamageTransforms } from "../features/automation/combat/damage-transform.mjs";
import { registerMeleeDamageScope } from "../features/automation/combat/melee-damage-scope.mjs";
import { registerEffectiveSize } from "../features/automation/combat/effective-size.mjs";
import { registerTurnMaintenance } from "../features/automation/maintenance/turn-maintenance.mjs";
import { registerElementDamage } from "../features/automation/maintenance/element-damage.mjs";
import { registerRankRollData } from "../features/automation/ranks/rolldata.mjs";
import { registerRankGrantConfig } from "../ui/rank-grant-config.mjs";
import { registerWealthDcConfig } from "../ui/wealth-dc-config.mjs";
import { registerTapReservesListener } from "../features/chakra/tap-reserves.mjs";
import { registerChakraConditionCombatHooks } from "../features/chakra/conditions.mjs";

export function registerSetupHook() {
  Hooks.once("setup", () => {
    runSteps("setup", {
      // combat end -> apply delayed Low Reserve fatigue
      registerChakraConditionCombatHooks,
      // _renderInner wrap — must run before first render
      installChakraTabPatch,
      // _getHeaderButtons wrap — "Sync Techniques" title-bar button
      installSynckitHeaderButton,
      // inject "Chakra Resistance" into item summary properties
      installTechniqueGetChatDataPatch,
      // prepend technique stat-block header into chat card / item summary
      installTechniqueGetDescriptionPatch,
      // .shinobi-roll + learn-check tooltips + chakra max tooltips
      registerLearnCheckListeners,
      // learn chat card → right-click "Add Action Point"
      registerLearnCardContextMenu,
      // mastery chat card → right-click "Add Action Point"
      registerMasterCardContextMenu,
      // Naruto d20 cards → AP / reroll context menu
      registerNarutoRollContextMenu,
      // PF1e quickbar/token HUD/hotbar technique use -> performTechnique
      installTechniqueUseRoutingPatch,
      // chakra tab: filter, drop zone, CRUD
      registerTechniqueListListeners,
      // Hero Statistics block on the Summary tab
      registerSummaryStats,
      // Has Chakra toggle in the Settings tab
      registerActorSettings,
      // Naruto Browse button on the Features tab
      registerFeatListListeners,
      // cascade-delete feat supplements on feat removal
      registerFeatGrantDeletion,
      // occupation drop → prompt + apply grants
      registerOccupationAutoApply,
      // occupation delete → reverse wealth/reputation
      registerOccupationAutoRevert,
      // PF1e charge attack AC penalty until next turn
      registerChargeDefensePenalty,
      // generic technique damage multiplication/type conversion
      registerTechniqueDamageTransforms,
      // Technique "Suppress damage bonuses": technique damage only
      damageBonusSuppression: () =>
        Hooks.on("pf1PreDamageRoll", (action, rollData, _parts, changes) =>
          suppressMarkedDamageBonuses(action, changes, rollData),
        ),
      // melee-only damage bonuses must not buff save/area technique actions
      registerMeleeDamageScope,
      // Helm Splitter Stance: weapon damage scales as one size larger
      registerEffectiveSize,
      // start-of-turn maintenance + spent-buff cleanup
      registerTurnMaintenance,
      // type configured maintenance-element attack damage at roll time
      registerElementDamage,
      // KOUSOKU/JOURYOKU effective rank (paid/temp/bonus + armor/condition penalties)
      registerRankRollData,
      // "Naruto Rank" grant section on PF1e buff sheets
      registerRankGrantConfig,
      // "Wealth DC" field on PF1e weapon/equipment/loot/consumable/container/implant sheets
      registerWealthDcConfig,
      // Chakra Reserve header → Tap Reserves dialog
      registerTapReservesListener,
    });
  });

  // Publish stable public API for downstream modules after all internal hooks are wired.
  Hooks.once("setup", () => {
    game.modules.get(MODULE_ID).api = buildPublicApi();
  });
}
