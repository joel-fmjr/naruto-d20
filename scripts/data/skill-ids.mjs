/**
 * Skill IDs of PF1e v11 and the ones PF1e v12 replaced them with. PF1e's own list is
 * `OLD_SKILL_DATA` in its `migration-data.mjs`, which it does not publish.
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

/** The v12 form of a skill ID, with or without a subskill (`crf.alchemy`). */
export function renameSkill(id) {
  const [parent, ...rest] = id.split(".");
  return [SKILL_RENAMES[parent] ?? parent, ...rest].join(".");
}
