import { buildNarutoRerollMessageData } from "../chat/rerolls.mjs";

const DISPEL_SKILL = "ckc";
const DISPEL_BONUS_CAP = 10;
const DISPEL_TRAINED_BONUS = 3;

export function isDispelCheckTechnique(item) {
  return item?.system?.automation?.dispelCheck === true;
}

/**
 * Dispel bonus: 1 per rank in the Chakra Control skill, capped at +10.
 * Pure helper so the cap is unit-testable.
 */
export function dispelCheckBonus(actor) {
  const rank = Number(actor?.system?.skills?.[DISPEL_SKILL]?.rank ?? 0) || 0;
  return Math.max(0, Math.min(rank, DISPEL_BONUS_CAP));
}

/**
 * Labeled modifiers of the dispel check: the ranks, plus +3 for having at least 1 rank.
 * Their total never exceeds +10.
 */
export function dispelCheckModifiers(actor) {
  const ranks = dispelCheckBonus(actor);
  if (!ranks) return [];
  const trained = Math.min(DISPEL_TRAINED_BONUS, DISPEL_BONUS_CAP - ranks);
  return [
    { value: ranks, labelKey: "NarutoD20.DispelCheck.Bonus" },
    { value: trained, labelKey: "NarutoD20.DispelCheck.Trained" },
  ].filter((modifier) => modifier.value > 0);
}

/**
 * Roll the dispel check (d20 + Chakra Control ranks, +3 if trained, max +10 total) through
 * PF1e's d20Roll so the native dialog (situational bonus, DC, roll mode) and chat card are
 * used. The caller types the target DC (the dispelled effect's save DC + 2) in the dialog.
 */
export async function rollDispelCheck(actor, item) {
  const parts = dispelCheckModifiers(actor).map(
    ({ value, labelKey }) => `${value}[${game.i18n.localize(labelKey)}]`
  );

  return pf1.dice.d20Roll({
    flavor: game.i18n.format("NarutoD20.DispelCheck.Flavor", { name: item.name }),
    parts,
    rollData: actor.getRollData?.() ?? {},
    speaker: ChatMessage.implementation.getSpeaker({ actor }),
    messageData: buildNarutoRerollMessageData(actor, "dispel-check"),
  });
}
