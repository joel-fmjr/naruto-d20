import { MODULE_ID } from "../../core/constants.mjs";

/** Compendium holding the discipline skills and Athletics. */
export const SKILL_PACK_ID = `${MODULE_ID}.skills`;

export const DISCIPLINE_SKILL_MAP = Object.freeze({
  "Chakra Control": "ckc",
  Fuinjutsu: "fui",
  Genjutsu: "gnj",
  Ninjutsu: "nin",
  Taijutsu: "tai",
  "Hachimon Tonkou": undefined,
  Training: undefined,
  "": undefined,
});

export const DISCIPLINE_LABEL_KEYS = Object.freeze({
  "Chakra Control": "NarutoD20.Technique.Discipline.ChakraControl",
  Fuinjutsu: "NarutoD20.Technique.Discipline.Fuinjutsu",
  Genjutsu: "NarutoD20.Technique.Discipline.Genjutsu",
  "Hachimon Tonkou": "NarutoD20.Technique.Discipline.HachimonTonkou",
  Ninjutsu: "NarutoD20.Technique.Discipline.Ninjutsu",
  Taijutsu: "NarutoD20.Technique.Discipline.Taijutsu",
  Training: "NarutoD20.Technique.Discipline.Training",
});

export const LEARN_DISCIPLINES = Object.freeze(
  Object.entries(DISCIPLINE_SKILL_MAP)
    .filter(([, skillKey]) => !!skillKey)
    .map(([discipline]) => discipline),
);

const CANONICAL_DISCIPLINE_LOOKUP = new Map(
  Object.keys(DISCIPLINE_LABEL_KEYS).map((discipline) => [
    normalizeDisciplineName(discipline),
    discipline,
  ]),
);

export const NARUTO_SKILLS = Object.freeze({
  ckc: { label: "NarutoD20.Skills.ckc", ability: "wis", discipline: "Chakra Control" },
  fui: { label: "NarutoD20.Skills.fui", ability: "int", discipline: "Fuinjutsu" },
  gnj: { label: "NarutoD20.Skills.gnj", ability: "cha", discipline: "Genjutsu" },
  tai: { label: "NarutoD20.Skills.tai", ability: "str", discipline: "Taijutsu" },
  nin: { label: "NarutoD20.Skills.nin", ability: "int", discipline: "Ninjutsu" },
});

/** Stable order matches NARUTO_SKILLS insertion order. Used by all reset/iter loops. */
export const LEARN_KEYS = Object.freeze(Object.keys(NARUTO_SKILLS));

export function normalizeDisciplineName(value) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase();
}

export function canonicalizeDisciplineName(value) {
  return CANONICAL_DISCIPLINE_LOOKUP.get(normalizeDisciplineName(value)) ?? null;
}

/**
 * Resolve the governing ability for a discipline: the actor's skill item wins,
 * then the canonical NARUTO_SKILLS mapping, then int.
 */
export function resolveSkillAbility(actor, skillKey) {
  return actor?.system?.skills?.[skillKey]?.ability || NARUTO_SKILLS[skillKey]?.ability || "int";
}

/** Localized discipline name, or the key itself when it is not a discipline. */
export function skillLabel(skillKey) {
  const label = NARUTO_SKILLS[skillKey]?.label;
  return label ? game.i18n.localize(label) : skillKey;
}

/** Offer our skill compendium in PF1e's skill settings. */
export function registerSkillPresets(config) {
  config.skillPresets.naruto = {
    label: "NarutoD20.SkillPresets.naruto",
    packs: ["pf1.skills-core", SKILL_PACK_ID],
  };
  config.skillPresets.narutoBackground = {
    label: "NarutoD20.SkillPresets.narutoBackground",
    packs: ["pf1.skills-core", "pf1.skills-background", SKILL_PACK_ID],
    background: true,
    sets: true,
  };
}

/**
 * `renderCampaignSetup` handler. PF1e's first-launch setup overwrites the skill
 * setting with the preset chosen there, so offer ours as the default.
 */
export function preselectSkillPreset(_app, element) {
  const select = element.querySelector('[name="optional.skills"]');
  if (select) select.value = "naruto";
}
