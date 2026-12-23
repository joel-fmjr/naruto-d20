/**
 * Naruto D20 — Main Entry Point
 *
 * Hook lifecycle ordering:
 *  [1] Foundry "init"                 → Register DataModel, item sheet, world settings
 *  [2] "pf1.register.DamageTypes"     → Register elemental damage types
 *      "pf1.register.Conditions"      → Register chakra conditions
 *  [3] "pf1.init"                     → Register buff targets, weapon config, patches (no i18n yet)
 *  [4] "i18nInit"                     → Order buff targets by localized label
 *  [5] Foundry "setup"                → Sheet patches, UI and automation hooks, public API
 *  [6] "pf1.actor.prepareBaseData"    → Init flag schema + reset computed fields
 *  [7] "pf1.change.targets"           → Map buff targets to flag paths (changes engine)
 *  [8] "pf1.actor.prepareDerivedData" → Compute all Shinobi statistics
 *  [9] "preCreateActor"               → Seed default flags on new actors
 * [10] "pf1.ready"                    → GM-only one-time migrations, after PF1e's own
 * [11] "pf1.rest.configure"           → Add chakra recovery to PF1e's rest batch
 *      "pf1.rest"                     → Unlinked tokens; re-evaluate chakra conditions
 */

import { registerInitHook } from "./lifecycle/init.mjs";
import { registerPf1InitHook } from "./lifecycle/pf1-init.mjs";
import { registerActorDataHooks } from "./lifecycle/actor-data.mjs";
import { registerSetupHook } from "./lifecycle/setup.mjs";
import { registerActorCreateHook } from "./lifecycle/actor-create.mjs";
import { registerReadyHook } from "./lifecycle/ready.mjs";
import { registerRestHook } from "./lifecycle/rest.mjs";
import { registerDamageTypes } from "./data/damage-types.mjs";
import { registerChakraConditions } from "./features/chakra/conditions.mjs";

registerInitHook();
registerPf1InitHook();
registerActorDataHooks();
Hooks.once("pf1.register.DamageTypes", registerDamageTypes);
Hooks.once("pf1.register.Conditions", registerChakraConditions);
registerSetupHook();
registerActorCreateHook();
registerReadyHook();
registerRestHook();
