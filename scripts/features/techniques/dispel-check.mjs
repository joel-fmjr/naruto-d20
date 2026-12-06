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

function actorLevel(actor) {
  const level = actor?.system?.details?.level?.value ?? actor?.system?.attributes?.hd?.total;
  return Number(level) || 0;
}

/**
 * Trained bonus: +3 with the maximum ranks allowed (ranks equal to character level), dropping
 * by 1 for each rank missing — 1 rank short is +2, 2 short is +1, 3 or more short is nothing.
 */
export function dispelTrainedBonus(actor) {
  const level = actorLevel(actor);
  if (!level) return 0;
  const ranks = Number(actor?.system?.skills?.[DISPEL_SKILL]?.rank ?? 0) || 0;
  const missing = Math.max(0, level - ranks);
  return Math.max(0, DISPEL_TRAINED_BONUS - missing);
}

/**
 * Labeled modifiers of the dispel check: the ranks, plus the trained bonus (+3 at maximum
 * ranks, less for each rank below the character level). Their total never exceeds +10.
 */
export function dispelCheckModifiers(actor) {
  const ranks = dispelCheckBonus(actor);
  if (!ranks) return [];
  const trained = Math.min(dispelTrainedBonus(actor), DISPEL_BONUS_CAP - ranks);
  return [
    { value: ranks, labelKey: "NarutoD20.DispelCheck.Bonus" },
    { value: trained, labelKey: "NarutoD20.DispelCheck.Trained" },
  ].filter((modifier) => modifier.value > 0);
}

/**
 * Roll the dispel check (d20 + Chakra Control ranks, trained bonus up to +3, max +10 total) through
 * PF1e's d20Roll so the native dialog (situational bonus, DC, roll mode) and chat card are
 * used. The caller types the target DC (the dispelled effect's save DC + 2) in the dialog.
 */
export async function rollDispelCheck(actor, item) {
  const parts = dispelCheckModifiers(actor).map(
    ({ value, labelKey }) => `${value}[${game.i18n.localize(labelKey)}]`,
  );

  return pf1.dice.d20Roll({
    flavor: game.i18n.format("NarutoD20.DispelCheck.Flavor", { name: item.name }),
    parts,
    rollData: actor.getRollData?.() ?? {},
    speaker: ChatMessage.implementation.getSpeaker({ actor }),
    messageData: buildNarutoRerollMessageData(actor, "dispel-check"),
  });
}
