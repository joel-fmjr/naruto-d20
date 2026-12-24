/**
 * Naruto D20 — Training rules
 *
 * The arithmetic of training, shared by learning and mastery: attempts, margins,
 * training time, conversion between the two training modes, and training chakra.
 * The attempt itself is run by `features/techniques/training-attempt.mjs`.
 */

import { MODULE_ID } from "../core/constants.mjs";
import {
  applyChakraSpend,
  availableChakra,
  calculateChakraSpend,
  canPayChakra,
} from "../features/chakra/ledger.mjs";
import { resolveSkillAbility } from "../features/actor-stats/skills.mjs";

export const PROGRESSION_MODES = Object.freeze({
  STANDARD: "standard",
  FOUR_HOUR_BLOCKS: "fourHourBlocks",
});

export const TRAINING_INTERRUPTION_SECONDS = 30 * 24 * 60 * 60;

export function getTrainingMode() {
  return game.settings.get(MODULE_ID, "learningProgressionMode") || PROGRESSION_MODES.STANDARD;
}

export function trainingTimestamp() {
  const worldTime = Number(game.time?.worldTime ?? 0) || 0;
  return worldTime > 0 ? worldTime : Math.floor(Date.now() / 1000);
}

export function characterLevel(actor) {
  return Number(actor.system.details?.level?.value ?? actor.system.details?.cr?.total ?? 0) || 0;
}

/** Attempts available for a run: 1 + ability mod + 1 per 2 ranks of the skill. */
export function getMaxAttempts(actor, skillKey) {
  if (!actor || !skillKey) return null;
  const ability = resolveSkillAbility(actor, skillKey);
  const abilityMod = Number(actor.system.abilities?.[ability]?.mod ?? 0) || 0;
  const ranks = Number(actor.system.skills?.[skillKey]?.rank ?? 0) || 0;
  return Math.max(1, 1 + abilityMod + Math.floor(ranks / 2));
}

// ── Exceptional success/failure margins ─────────────────────────────────────

export function marginAward(margin, mode) {
  if (mode === PROGRESSION_MODES.STANDARD) return 1;
  if (margin >= 15) return 4;
  const inclusive = game.settings.get(MODULE_ID, "learnMarginInclusive");
  return inclusive ? (margin >= 5 ? 2 : 1) : margin > 5 ? 2 : 1;
}

function clearsFiveBoundary(margin) {
  const inclusive = game.settings.get(MODULE_ID, "learnMarginInclusive");
  return inclusive ? margin >= 5 : margin > 5;
}

function failsFiveBoundary(margin) {
  const inclusive = game.settings.get(MODULE_ID, "learnMarginInclusive");
  return inclusive ? margin <= -5 : margin < -5;
}

// ── Training time (blocks) ──────────────────────────────────────────────────

export function trainingBlocksForRoll(rank, mode, margin) {
  if (mode === PROGRESSION_MODES.FOUR_HOUR_BLOCKS) return 1;

  const safeRank = Math.max(1, Number(rank) || 1);
  const baseBlocks = safeRank * 2;
  if (margin >= 15) return Math.max(1, Math.ceil(baseBlocks * 0.25));
  if (clearsFiveBoundary(margin)) return Math.max(1, Math.ceil(baseBlocks * 0.5));
  if (failsFiveBoundary(margin)) return Math.max(1, Math.ceil(baseBlocks * 1.5));
  return baseBlocks;
}

/** Blocks in one day of training. */
const BLOCKS_PER_DAY = 2;

/**
 * Blocks whose chakra an attempt costs. A standard attempt takes days, and the
 * pool recovers between them, so it costs at most one day of training.
 */
export function chargedTrainingBlocks(mode, trainingBlocks) {
  return mode === PROGRESSION_MODES.STANDARD
    ? Math.min(BLOCKS_PER_DAY, trainingBlocks)
    : trainingBlocks;
}

/** Blocks the actor must be able to pay for before rolling: the most an attempt can cost. */
export function requiredTrainingBlocks(mode) {
  return mode === PROGRESSION_MODES.STANDARD ? BLOCKS_PER_DAY : 1;
}

// ── Training mode conversion ────────────────────────────────────────────────
// Progress, attempts and the GM's target only mean something in the mode they
// were counted in, so each run stores its mode. Runs from before that field
// have none and count as the current mode.

const blocksPerSuccess = (rank) => Math.max(1, Number(rank) || 1) * 2;

/** The GM's target in the units of `mode`, or null when the rules decide. */
export function trainingTargetOverride(state, mode, rank) {
  const stored = Math.floor(Number(state?.successesOverride) || 0);
  if (stored <= 0) return null;
  if (!state.mode || state.mode === mode) return stored;
  return mode === PROGRESSION_MODES.FOUR_HOUR_BLOCKS
    ? stored * blocksPerSuccess(rank)
    : Math.ceil(stored / blocksPerSuccess(rank));
}

/** Standard → raw successes; four-hour blocks → rank × successes × 2. */
export function derivedTrainingTarget(mode, { rank, successes }) {
  return mode === PROGRESSION_MODES.FOUR_HOUR_BLOCKS
    ? successes * blocksPerSuccess(rank)
    : successes;
}

/** Progress a run needs in `mode`. */
export function trainingTarget(state, mode, { rank, successes }) {
  return (
    trainingTargetOverride(state, mode, rank) ?? derivedTrainingTarget(mode, { rank, successes })
  );
}

/**
 * A run as counted in `mode`, without changing what is stored. Progress keeps
 * its proportion, rounded down. Blocks have no attempts, so a run that moves to
 * the standard mode starts with one attempt used per success it is worth.
 */
export function convertTrainingState(state, mode, { rank, successes, maxAttempts = null }) {
  const from = state?.mode || mode;
  if (from === mode) return { ...state, mode };

  const target = trainingTarget(state, mode, { rank, successes });
  const storedTarget = trainingTarget(state, from, { rank, successes });
  const stored = Math.min(storedTarget, Math.max(0, Number(state.progress) || 0));
  const progress = Math.floor((stored * target) / storedTarget);
  const attemptsUsed =
    mode === PROGRESSION_MODES.FOUR_HOUR_BLOCKS
      ? Number(state.trainingBlocks) || 0
      : Math.min(progress, Math.max(0, (maxAttempts ?? Infinity) - 1));

  return {
    ...state,
    mode,
    progress,
    attemptsUsed,
    successesOverride: trainingTargetOverride(state, mode, rank),
  };
}

// ── Training chakra ─────────────────────────────────────────────────────────

export function trainingChakraCost(actor, blocks) {
  const poolMax = Number(actor.flags?.[MODULE_ID]?.chakra?.pool?.max ?? 0) || 0;
  return Math.max(0, Math.floor(poolMax * 0.4 * blocks));
}

export function warnInsufficientTrainingChakra(actor, amount, available = availableChakra(actor)) {
  ui.notifications.warn(
    game.i18n.format("NarutoD20.Notifications.TrainingChakraRequired", {
      actor: actor.name,
      amount,
      available,
    }),
  );
}

export function canPayTrainingChakra(actor, amount) {
  if (!game.settings.get(MODULE_ID, "deductLearningChakra") || amount <= 0) return true;
  return canPayChakra(actor, amount);
}

/**
 * Charge an attempt that was already rolled. The cost was checked before the
 * roll; if the pool changed since, take what is left rather than lose the roll.
 */
export async function applyTrainingChakraDeduction(actor, amount) {
  if (!game.settings.get(MODULE_ID, "deductLearningChakra") || amount <= 0) {
    return { deducted: 0, fromTemp: 0, fromPool: 0, fromGrants: [] };
  }

  // Unlike a technique, training does not trigger the Emergency Transfer.
  const spend = calculateChakraSpend(actor, amount, { emergencyTransfer: false });
  const { fromTemp, fromPool, fromGrants } = await applyChakraSpend(actor, spend);
  return { deducted: fromTemp + fromPool, fromTemp, fromPool, fromGrants };
}
