/**
 * What the technique sheet's templates show beyond PF1e's own item context.
 */

import { MODULE_ID } from "../../core/constants.mjs";
import { DISCIPLINE_SKILL_MAP } from "../actor-stats/skills.mjs";
import { COMPONENT_FIELDS } from "./header.mjs";
import { buildLearningView } from "./learn.mjs";
import { buildMasteryView } from "./master.mjs";
import { COMPLEXITY_TABLE, TECHNIQUE_DESCRIPTORS } from "./model.mjs";
import { DESCRIPTOR_FIELD } from "./sheet-form.mjs";
import { canAffordTechnique } from "./use.mjs";
import {
  buildWeaponAttackFormData,
  buildWeaponAttackSummary,
  WEAPON_ATTACK_DAMAGE_MODE_CHOICES,
  WEAPON_ATTACK_FILTER_CHOICES,
  WEAPON_ATTACK_HELD_CHOICES,
  WEAPON_ATTACK_PRESET_CHOICES,
} from "./weapon-attack-sheet.mjs";

const DISCIPLINE = "NarutoD20.Technique.Discipline";
const DISCIPLINE_CHOICES = {
  "": `${DISCIPLINE}.none`,
  "Chakra Control": `${DISCIPLINE}.ChakraControl`,
  Fuinjutsu: `${DISCIPLINE}.Fuinjutsu`,
  Genjutsu: `${DISCIPLINE}.Genjutsu`,
  "Hachimon Tonkou": `${DISCIPLINE}.HachimonTonkou`,
  Ninjutsu: `${DISCIPLINE}.Ninjutsu`,
  Taijutsu: `${DISCIPLINE}.Taijutsu`,
  Training: `${DISCIPLINE}.Training`,
};

const TARGET_MODE_CHOICES = {
  auto: "NarutoD20.Automation.TargetMode.Auto",
  self: "NarutoD20.Automation.TargetMode.Self",
  selected: "NarutoD20.Automation.TargetMode.Selected",
};

const EMPOWER_MODE_CHOICES = { damageBonus: "NarutoD20.Empower.Mode.DamageBonus" };

const MAINTENANCE = "NarutoD20.Automation.Maintenance";
const MAINTENANCE_CHOICES = {
  resource: {
    "": `${MAINTENANCE}.Resource.None`,
    chakra: `${MAINTENANCE}.Resource.Chakra`,
    hp: `${MAINTENANCE}.Resource.Hp`,
    chakraDamage: `${MAINTENANCE}.Resource.ChakraDamage`,
  },
  policy: { prompt: `${MAINTENANCE}.Policy.Prompt`, forced: `${MAINTENANCE}.Policy.Forced` },
  waiver: {
    "": `${MAINTENANCE}.Waiver.None`,
    step: `${MAINTENANCE}.Waiver.Step`,
    freeUse: `${MAINTENANCE}.Waiver.FreeUse`,
  },
  choice: { "": `${MAINTENANCE}.Choice.None`, mode: `${MAINTENANCE}.Choice.Mode` },
};

/** A select without the stored value would show, and then save, its first option. */
export function withStoredChoice(choices, stored) {
  if (stored === undefined || stored === null || stored in choices) return choices;
  return { ...choices, [stored]: stored };
}

export function buildDescriptorChoices(descriptors) {
  return TECHNIQUE_DESCRIPTORS.map((label) => ({
    label,
    name: `${DESCRIPTOR_FIELD}${label}`,
    checked: descriptors.has(label),
  }));
}

function localizeChoices(choices, stored) {
  const labels = Object.entries(choices).map(([key, label]) => [key, game.i18n.localize(label)]);
  return withStoredChoice(Object.fromEntries(labels), stored);
}

/** Everything of ours the parts show. PF1e's context is left to PF1e. */
export function buildTechniqueContext(item) {
  const { actor, system } = item;
  const descriptors = new Set(system.descriptors ?? []);
  const learning = buildLearningView(item, actor);
  const weaponAttack = buildWeaponAttackFormData(item, {
    damageTypeRegistry: pf1.registry?.damageTypes,
  });
  const components = COMPONENT_FIELDS.map(([field, label]) => ({
    name: `system.${field}`,
    label,
    checked: system[field] === true,
  }));

  return {
    derived: system.derived,
    learning,
    mastery: buildMasteryView(item, actor),
    descriptorList: TECHNIQUE_DESCRIPTORS.filter((label) => descriptors.has(label)),
    descriptorChoices: buildDescriptorChoices(descriptors),
    componentList: components.filter(({ checked }) => checked).map(({ label }) => label),
    componentChoices: components,
    disciplineChoices: localizeChoices(DISCIPLINE_CHOICES, system.discipline),
    complexityChoices: withStoredChoice(
      Object.fromEntries(Object.keys(COMPLEXITY_TABLE).map((key) => [key, key])),
      system.complexity,
    ),
    weaponAttack,
    ...buildAutomationFields(system),
    actionRows: {
      canUse: canUseTechnique(item, learning),
      performHint: buildPerformHint(item),
      weaponAttack: buildWeaponAttackSummary(weaponAttack, (key, data) =>
        data ? game.i18n.format(key, data) : game.i18n.localize(key),
      ),
    },
  };
}

/** Choices of the selects on the Automation tab. */
export function buildAutomationChoices(system) {
  const { empower, maintenance, targetMode } = system.automation ?? {};
  return {
    targetMode: localizeChoices(TARGET_MODE_CHOICES, targetMode),
    empowerMode: localizeChoices(EMPOWER_MODE_CHOICES, empower?.mode),
    maintenance: Object.fromEntries(
      Object.entries(MAINTENANCE_CHOICES).map(([key, choices]) => [
        key,
        localizeChoices(choices, maintenance?.[key]),
      ]),
    ),
    weaponAttack: {
      preset: localizeChoices(WEAPON_ATTACK_PRESET_CHOICES),
      filter: localizeChoices(WEAPON_ATTACK_FILTER_CHOICES),
      damageMode: localizeChoices(WEAPON_ATTACK_DAMAGE_MODE_CHOICES),
      held: localizeChoices(WEAPON_ATTACK_HELD_CHOICES),
    },
  };
}

/** Which Automation fields apply to the current settings. */
function buildAutomationFields(system) {
  const { empower = {}, maintenance = {} } = system.automation ?? {};
  const subtypes = String(system.subtype ?? "")
    .toLowerCase()
    .split(/\s*,\s*/);
  return {
    empowerFields: {
      show: empower.enabled === true,
      hasPerformIncrease: Number(empower.performIncreaseEvery ?? 0) > 0,
    },
    maintenanceFields: {
      show: maintenance.enabled === true,
      hasCost: Boolean(maintenance.resource),
      showWaiverStep: maintenance.waiver === "step",
      showFreeRounds: maintenance.waiver === "freeUse",
      showAllowStanceStacking: subtypes.includes("stance"),
      showElementDoubleStep: maintenance.element === true,
    },
  };
}

function canUseTechnique(item, learning) {
  if (!item.actor?.isOwner || !canAffordTechnique(item.actor, item)) return false;
  return learning.effectivelyLearned || !game.settings.get(MODULE_ID, "enforceLearning");
}

function buildPerformHint({ actor, system }) {
  if (!actor) return "Equip on an actor to use.";
  const skillKey = DISCIPLINE_SKILL_MAP[system.discipline];
  if (!skillKey) return "No perform check required for this discipline.";

  const { skillThreshold, masteryPerform = 0, performDC } = system.derived;
  const ranks = actor.system.skills?.[skillKey]?.rank ?? 0;
  const label = masteryPerform > 0 ? `${ranks}+${masteryPerform}` : `${ranks}`;
  return ranks + masteryPerform >= skillThreshold
    ? `Ranks ${label}/${skillThreshold} — auto-perform.`
    : `Ranks ${label}/${skillThreshold} — must roll vs DC ${performDC}.`;
}
