import { TECHNIQUE_ITEM_TYPE } from "../../core/constants.mjs";
import { getActorStrengthRankLevel } from "../automation/ranks/effective-level.mjs";

export function getTechniqueCasterLevel(item, actor = item?.actor) {
  const charLevel =
    actor?.system?.details?.level?.value ?? actor?.system?.attributes?.hd?.total ?? 0;
  const offset = item?.system?.derived?.masteryLevel ?? 0;
  return charLevel + offset;
}

/**
 * Give technique formulas `@cl` and `@strRankLevel`. Techniques have no caster
 * level, so cl = character level + the mastery "Level" offset (acts like a
 * spell's caster level offset).
 *
 * The hook also runs for actions, which build on their item's roll data, so
 * adding the values to the item is enough.
 */
export function registerTechniqueRollData() {
  Hooks.on("pf1.rollData", (document, rollData) => {
    if (document.type !== TECHNIQUE_ITEM_TYPE) return;
    rollData.cl = getTechniqueCasterLevel(document);
    rollData.strRankLevel = getActorStrengthRankLevel(document.actor);
  });
}
