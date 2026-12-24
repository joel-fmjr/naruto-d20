import { MODULE_ID } from "./constants.mjs";

const ACTION = "models.components.Action.prototype";
const ACTOR_SHEET = "applications.actor.abstract.BaseCharacterSheetPF.prototype";

/**
 * Every PF1e function this module replaces or wraps, as a path inside `pf1`, and the
 * feature that stops working without it (`NarutoD20.Pf1Changed` in the language files).
 * Add a line here when changing another one.
 */
export const PF1_FUNCTIONS = [
  // techniques/save-dc.mjs
  { path: `${ACTION}.getDC`, feature: "TechniqueDC" },
  // techniques/range.mjs
  { path: `${ACTION}.getRange`, feature: "TechniqueRange" },
  // automation/combat/damage-transform.mjs
  { path: `${ACTION}.rollDamage`, feature: "DamageMultiplier" },
  // techniques/action-use-adjustments.mjs, techniques/weapon-attack.mjs, core/pf1-workarounds.mjs
  { path: `${ACTION}.prepareData`, feature: "TechniqueAttacks" },
  { path: "components.ActionUse.prototype.getMessageData", feature: "TechniqueAttacks" },
  { path: "components.ActionUse.prototype.generateAttacks", feature: "TechniqueAttacks" },
  { path: "components.AttackInstance.prototype._resolveBonuses", feature: "TechniqueAttacks" },
  // automation/training/weight-carry.mjs
  { path: "documents.ActorPF.prototype.getCarriedWeight", feature: "TrainingWeights" },
  // ui/chakra-tab.mjs, ui/keep-typed-text.mjs, actor-stats/summary-stats.mjs
  { path: `${ACTOR_SHEET}._getTabsConfig`, feature: "ActorSheets" },
  { path: `${ACTOR_SHEET}._configureRenderParts`, feature: "ActorSheets" },
  { path: `${ACTOR_SHEET}._preparePartContext`, feature: "ActorSheets" },
  { path: `${ACTOR_SHEET}._renderHTML`, feature: "ActorSheets" },
  { path: `${ACTOR_SHEET}._preSyncPartState`, feature: "ActorSheets" },
  { path: `${ACTOR_SHEET}._syncPartState`, feature: "ActorSheets" },
  // ui/rank-grant-config.mjs, ui/wealth-dc-config.mjs
  { path: "applications.item.BuffSheetPF.prototype._renderHTML", feature: "ItemSheets" },
  {
    path: "applications.item.abstract.PhysicalItemSheetPF.prototype._renderHTML",
    feature: "ItemSheets",
  },
  // core/pf1-workarounds.mjs
  { path: "models.item.abstract.ActionItemModel.migrateData", feature: "WorldMigration" },
  { path: "models.actor.abstract.BaseCharacterModel.migrateData", feature: "WorldMigration" },
];

/** Must run before the module changes them: some changes would hide that one is missing. */
export function findMissingPf1Functions(pf1 = globalThis.pf1) {
  return PF1_FUNCTIONS.filter(({ path }) => {
    const found = path.split(".").reduce((target, key) => target?.[key], pf1);
    return typeof found !== "function";
  });
}

/** Tell the GM which features a PF1e update may have broken. */
export function warnMissingPf1Functions(missing) {
  if (!missing.length || !game.user.isGM) return;
  console.error(
    `${MODULE_ID} | PF1e functions not found:`,
    missing.map(({ path }) => `pf1.${path}`),
  );
  const features = [...new Set(missing.map(({ feature }) => feature))].map((feature) =>
    game.i18n.localize(`NarutoD20.Pf1Changed.${feature}`),
  );
  ui.notifications.warn(
    game.i18n.format("NarutoD20.Pf1Changed.Warning", {
      features: game.i18n.getListFormatter().format(features),
    }),
    { permanent: true },
  );
}
