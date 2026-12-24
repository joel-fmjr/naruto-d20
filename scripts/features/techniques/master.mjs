/**
 * Naruto D20 — Technique Mastery
 *
 * Mastery runs the same training sequence as learning (`training-attempt.mjs`).
 * On reaching a step's required successes the technique advances one mastery
 * step (`system.mastery`) and the run starts over.
 *
 * Rule differences vs learning (learn_mechanics.md § Mastery, p.107):
 *   • Gated on the technique already being learned; steps are sequential.
 *   • Mastery Learn DC = learnDC + (Hijutsu +2 / Kinjutsu +5).
 *   • Step-5 attempts take a −2 penalty on the check.
 *   • Per-step successes come from MASTERY_SUCCESSES + the technique's success
 *     modifiers; then mode-scaled exactly like learning.
 */

import { MAX_MASTERY_STEP } from "../../core/constants.mjs";
import { masteryCurrentTechniqueIdPath } from "../../core/flag-paths.mjs";
import { buildMasteryCheckBreakdown } from "../chakra/bonus-sources.mjs";
import { MASTERY_SUCCESSES } from "./model.mjs";
import {
  getTechniqueLearningResolution,
  isTechniqueEffectivelyLearned,
  resolveTechniqueLearningSkill,
} from "./learn.mjs";
import { getMaxAttempts, getTrainingMode } from "../../data/training-progression.mjs";
import {
  EMPTY_RUN,
  buildRunView,
  registerTrainingReroll,
  runTrainingAttempt,
  runUpdate,
  trainingActor,
} from "./training-attempt.mjs";

// ── Step / target / DC helpers ──────────────────────────────────────────────

/** Achieved mastery step (0–5). */
function currentStep(item) {
  return Math.max(0, Math.min(MAX_MASTERY_STEP, Number(item.system.mastery ?? 0) || 0));
}

/** The step this run is working toward (achieved + 1), clamped to 5. */
function targetStep(item) {
  return Math.min(MAX_MASTERY_STEP, currentStep(item) + 1);
}

/** Successes the rules ask for the next step: its base plus the technique's modifiers. */
function stepSuccesses(item) {
  const base = MASTERY_SUCCESSES[targetStep(item)] ?? 1;
  const modifier = Number(item.system.derived?.successModifier ?? 0) || 0;
  return Math.max(1, base + modifier);
}

function getMasteryLearnDC(item) {
  const base = Number(item.system.derived?.learnDC ?? 10) || 10;
  const descriptors = item.system.descriptors ?? new Set();
  let dc = base;
  if (item.system.isHijutsu || descriptors.has?.("Hijutsu")) dc += 2;
  if (item.system.isKinjutsu || descriptors.has?.("Kinjutsu")) dc += 5;
  return dc;
}

/** What mastery has of its own in the shared training sequence. */
export const MASTERY = {
  runKey: "masteryLearning",
  cards: "NarutoD20.Cards.Master",
  completedLead: "StepAchievedLead",
  rerollSource: "master-attempt",
  currentTechniquePath: masteryCurrentTechniqueIdPath,
  requirement: (item) => ({
    rank: Math.max(1, Number(item.system.rank ?? 1) || 1),
    successes: stepSuccesses(item),
  }),
  maxAttempts: (_item, actor, skillKey) => getMaxAttempts(actor, skillKey),
  learnDC: getMasteryLearnDC,
  checkParts: (item, actor, { skillKey }) =>
    buildMasteryCheckBreakdown(actor, skillKey, { item })?.parts ?? null,
  penaltyParts: (item) => (targetStep(item) === MAX_MASTERY_STEP ? ["-2[Step 5 Mastery]"] : []),
  textData: (item) => ({ step: targetStep(item) }),
  // Advance the achieved step and clear the run for the next one.
  outcome: (item, { completed }) =>
    completed ? { "system.mastery": targetStep(item), ...runUpdate(MASTERY, EMPTY_RUN) } : {},
};

// ── Sheet view ──────────────────────────────────────────────────────────────

export function buildMasteryView(item, actor, mode = getTrainingMode()) {
  const step = currentStep(item);
  const next = targetStep(item);
  const atMax = step >= MAX_MASTERY_STEP;

  const learned = isTechniqueEffectivelyLearned(item);
  // Skill for display only — resolved without prompting (null for an
  // unconfigured Training technique).
  const { skillKey } = getTechniqueLearningResolution(item, actor);

  return {
    ...buildRunView(MASTERY, item, actor, { skillKey, mode }),
    step,
    nextStep: next,
    atMax,
    learned,
    canMaster: learned && !atMax,
    learnDC: getMasteryLearnDC(item),
    isStep5: next === MAX_MASTERY_STEP,
  };
}

// ── Attempt flow ────────────────────────────────────────────────────────────

export async function attemptMasterTechnique(item) {
  const actor = trainingActor(item, "NarutoD20.Notifications.EquipToMaster");
  if (!actor) return;

  if (!validateMasteryState(item)) return;

  const learningSkill = await resolveTechniqueLearningSkill(item, actor);
  if (!learningSkill) return;

  if (!learningSkill.skillKey) {
    ui.notifications.warn(
      game.i18n.format("NarutoD20.Notifications.MasterySkillRequired", {
        actor: actor.name,
        name: item.name,
      }),
    );
    return;
  }

  return runTrainingAttempt(MASTERY, item, actor, learningSkill);
}

function validateMasteryState(item) {
  if (!isTechniqueEffectivelyLearned(item)) {
    ui.notifications.warn(
      game.i18n.format("NarutoD20.Notifications.NotLearnedForMastery", { name: item.name }),
    );
    return false;
  }
  if (currentStep(item) >= MAX_MASTERY_STEP) {
    ui.notifications.info(
      game.i18n.format("NarutoD20.Notifications.AlreadyMaxMastery", { name: item.name }),
    );
    return false;
  }
  return true;
}

/** Register the reroll / "Add Action Point" handlers on the mastery roll card. */
export function registerMasterCardContextMenu() {
  registerTrainingReroll(MASTERY);
}
