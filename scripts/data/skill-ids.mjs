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

/**
 * The v12 form of a skill ID, with or without a subskill (`crf.alchemy`). Also
 * gives a custom skill the ID it gets when PF1e does not accept its old one.
 */
export function renameSkill(id) {
  if (!id) return id;
  const [parent, ...rest] = id.split(".");
  return [SKILL_RENAMES[parent] ?? toSkillId(parent), ...rest.map(toSkillId)].join(".");
}

/**
 * An ID that PF1e v12 accepts for a skill item. Same result as its
 * `pf1.utils.createTag(id, { camelCase: true, allowUpperCase: true })`, which
 * the tools outside Foundry cannot call. A valid ID stays as it is.
 */
export function toSkillId(id) {
  const words = id
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^a-zA-Z0-9_\s]/g, "")
    .trim()
    .replace(/^\d+/, "")
    .trim()
    .split(/\s+/);
  const slug = words
    .map((word, i) => word.slice(0, 1)[i ? "toUpperCase" : "toLowerCase"]() + word.slice(1))
    .join("");
  return slug || "custom";
}
