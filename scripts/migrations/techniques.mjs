import { TECHNIQUE_ITEM_TYPE } from "../core/constants.mjs";
import { planAthleticsReferences } from "./skills.mjs";
import { isPending } from "./verify.mjs";

/**
 * The update that saves a technique the model has converted from v11 data, or
 * null when there is nothing to save. PF1e refuses anything but a replacement
 * of the whole `system` while a conversion is unsaved.
 */
export function planTechniqueUpdate(item) {
  if (item.type !== TECHNIQUE_ITEM_TYPE || !isPending(item)) return null;
  const { system } = item.toObject();
  delete system._pending;
  for (const [path, value] of Object.entries(planAthleticsReferences(system) ?? {})) {
    foundry.utils.setProperty({ system }, path, value);
  }
  if (system.automation?.skillCheck === "ath") system.automation.skillCheck = "athletics";
  if (system.actions) {
    const actions = JSON.stringify(system.actions).replace(/@skills\.ath\b/g, "@skills.athletics");
    system.actions = JSON.parse(actions);
  }
  return { system: globalThis._replace(system) };
}
