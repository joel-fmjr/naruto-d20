import { buildNarutoRerollMessageData } from "../chat/rerolls.mjs";

const DISPEL_SKILL = "ckc";
const DISPEL_RANK_CAP = 10;

export function isDispelCheckTechnique(item) {
  return item?.system?.automation?.dispelCheck === true;
}

/**
 * Dispel bonus: 1 per rank in the Chakra Control skill, capped at +10.
 * Pure helper so the cap is unit-testable.
 */
export function dispelCheckBonus(actor) {
  const rank = Number(actor?.system?.skills?.[DISPEL_SKILL]?.rank ?? 0) || 0;
  return Math.max(0, Math.min(rank, DISPEL_RANK_CAP));
}

/**
 * Roll the dispel check (d20 + Chakra Control ranks, max +10) through PF1e's d20Roll so the
 * native dialog (situational bonus, DC, roll mode) and chat card are used. The caller types
 * the target DC (the dispelled effect's save DC + 2) in the dialog.
 */
export async function rollDispelCheck(actor, item) {
  const bonus = dispelCheckBonus(actor);
  const parts = bonus ? [`${bonus}[${game.i18n.localize("NarutoD20.DispelCheck.Bonus")}]`] : [];

  return pf1.dice.d20Roll({
    flavor: game.i18n.format("NarutoD20.DispelCheck.Flavor", { name: item.name }),
    parts,
    rollData: actor.getRollData?.() ?? {},
    speaker: ChatMessage.implementation.getSpeaker({ actor }),
    messageData: buildNarutoRerollMessageData(actor, "dispel-check"),
  });
}
