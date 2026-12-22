/**
 * IDs that PF1e v12 or this module renamed, for the tools that check the
 * compendium source. PF1e's own list is `OLD_SKILL_DATA` in its
 * `migration-data.mjs`.
 */

/** v11 skill ID → v12 skill ID. The five disciplines kept theirs. */
export const SKILL_RENAMES = Object.freeze({
  acr: "acrobatics",
  apr: "appraise",
  art: "artistry",
  ath: "athletics",
  blf: "bluff",
  clm: "climb",
  crf: "craft",
  dev: "disableDevice",
  dip: "diplomacy",
  dis: "disguise",
  esc: "escapeArtist",
  han: "handleAnimal",
  hea: "heal",
  int: "intimidate",
  kar: "knowledge.arcana",
  kdu: "knowledge.dungeoneering",
  ken: "knowledge.engineering",
  kge: "knowledge.geography",
  khi: "knowledge.history",
  klo: "knowledge.local",
  kna: "knowledge.nature",
  kno: "knowledge.nobility",
  kpl: "knowledge.planes",
  kre: "knowledge.religion",
  lin: "linguistics",
  lor: "lore",
  per: "perception",
  prf: "perform",
  pro: "profession",
  rid: "ride",
  sen: "senseMotive",
  slt: "sleightOfHand",
  spl: "spellcraft",
  ste: "stealth",
  sur: "survival",
  swm: "swim",
  umd: "useMagicDevice",
});

/** Change targets that never existed in PF1e and did nothing. */
export const TARGET_RENAMES = Object.freeze({
  "sav.fort": "fort",
  "sav.ref": "ref",
  "sav.will": "will",
});

/** The v12 form of a skill ID, with or without a subskill (`crf.alchemy`). */
export function renameSkill(id) {
  const [parent, ...rest] = id.split(".");
  return [SKILL_RENAMES[parent] ?? parent, ...rest].join(".");
}

/** The v12 form of a change or context note target. */
export function renameTarget(target) {
  if (target?.startsWith("skill.")) return `skill.${renameSkill(target.slice(6))}`;
  return TARGET_RENAMES[target] ?? target;
}
