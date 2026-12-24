/**
 * Naruto D20 — Training attempts
 *
 * Learning a technique and mastering it are the same sequence: check rank and
 * chakra, drop an interrupted run, roll, charge the chakra, count the result,
 * save the run and write the card. Later, a reroll or an Action Point resolves
 * that same attempt again. The sequence lives here once; each flow only says
 * what is different about it.
 *
 * @typedef {object} TrainingFlow
 * @property {string} runKey  Field of `item.system` that stores the run.
 * @property {string} cards  i18n group of the flow's cards.
 * @property {string} completedLead  Key, in `cards`, of the text of a finished run.
 * @property {string} rerollSource  Identifies the flow on roll cards already in the chat log.
 * @property {string} currentTechniquePath  Actor flag with the technique being trained.
 * @property {(item) => {rank: number, successes: number}} requirement  What the rules ask for.
 * @property {(item, actor, skillKey: string) => number|null} maxAttempts
 * @property {(item) => number} learnDC
 * @property {(item, actor, learningSkill: object) => string[]|null} checkParts
 *   Parts of the roll, or null when the actor's data is not ready.
 * @property {(item) => string[]} [penaltyParts]  Penalties of the flow, last in the roll.
 * @property {(item) => object} [textData]  Extra values for the card texts.
 * @property {(run: object) => boolean} [isClosed]  Whether the run can no longer be altered.
 * @property {(item, result: object) => object} outcome
 *   Item changes of the flow itself, saved over the run's own.
 */

import { MODULE_ID } from "../../core/constants.mjs";
import { actionPointsPath } from "../../core/flag-paths.mjs";
import {
  PROGRESSION_MODES,
  TRAINING_INTERRUPTION_SECONDS,
  applyTrainingChakraDeduction,
  canPayTrainingChakra,
  chargedTrainingBlocks,
  convertTrainingState,
  derivedTrainingTarget,
  getTrainingMode,
  marginAward,
  requiredTrainingBlocks,
  trainingBlocksForRoll,
  trainingChakraCost,
  trainingTarget,
  trainingTargetOverride,
  trainingTimestamp,
  warnInsufficientTrainingChakra,
} from "../../data/training-progression.mjs";
import { skillLabel } from "../actor-stats/skills.mjs";
import { refundChakra } from "../chakra/ledger.mjs";
import { rollD20Check } from "../chat/d20-check.mjs";
import {
  buildActionPointContent,
  buildActionPointFlags,
  markNarutoRollRerollable,
  registerNarutoRerollHandler,
} from "../chat/rerolls.mjs";
import { applyChatVisibility } from "../chat/visibility.mjs";

const MAX_FAILURE_INSIGHT = 5;

const num = (value) => Number(value ?? 0) || 0;
const clampInsight = (value) => Math.min(MAX_FAILURE_INSIGHT, Math.max(0, num(value)));

// ── The run ─────────────────────────────────────────────────────────────────

const storedRun = (flow, item) => item.system[flow.runKey] ?? {};

/** Item changes that write `fields` on the flow's run. */
export function runUpdate(flow, fields) {
  return Object.fromEntries(
    Object.entries(fields).map(([key, value]) => [`system.${flow.runKey}.${key}`, value]),
  );
}

/** A run with nothing counted. The time of the last training is kept by the caller. */
export const EMPTY_RUN = Object.freeze({
  progress: 0,
  attemptsUsed: 0,
  failureInsight: 0,
  trainingBlocks: 0,
  chakraSpent: 0,
  actionPointBonus: 0,
});

/** Progress the run needs, in the units of `mode`. A GM override wins. */
export function runTarget(flow, item, mode = getTrainingMode()) {
  return trainingTarget(storedRun(flow, item), mode, flow.requirement(item));
}

function convertRun(flow, item, actor, { run, skillKey, mode }) {
  return convertTrainingState(run, mode, {
    ...flow.requirement(item),
    maxAttempts: flow.maxAttempts(item, actor, skillKey),
  });
}

/** What the sheets show of a run, counted in `mode`. */
export function buildRunView(flow, item, actor, { skillKey, mode }) {
  const run = convertRun(flow, item, actor, { run: storedRun(flow, item), skillKey, mode });
  const targetProgress = runTarget(flow, item, mode);
  const trainingBlocks = num(run.trainingBlocks);
  return {
    progress: Math.min(num(run.progress), targetProgress),
    targetProgress,
    requiredSuccesses: targetProgress,
    derivedSuccesses: derivedTrainingTarget(mode, flow.requirement(item)),
    successesOverride: run.successesOverride ?? null,
    attemptsUsed: num(run.attemptsUsed),
    maxAttempts: flow.maxAttempts(item, actor, skillKey),
    failureInsight: num(run.failureInsight),
    trainingBlocks,
    trainingDays: trainingBlocks / 2,
    chakraSpent: num(run.chakraSpent),
    actionPointBonus: num(run.actionPointBonus),
    mode,
    isFourHourBlocks: mode === PROGRESSION_MODES.FOUR_HOUR_BLOCKS,
  };
}

// ── The attempt ─────────────────────────────────────────────────────────────

/** The actor that trains `item`, or null after warning why there is none. */
export function trainingActor(item, noActorKey) {
  const actor = item.actor;
  if (!actor) {
    ui.notifications.warn(game.i18n.localize(noActorKey));
    return null;
  }
  if (!actor.isOwner) {
    ui.notifications.warn(
      game.i18n.format("NarutoD20.Notifications.NoPermissionUpdate", { actor: actor.name }),
    );
    return null;
  }
  return actor;
}

/** Roll one attempt and apply everything that follows from it. Returns its message. */
export async function runTrainingAttempt(flow, item, actor, learningSkill) {
  const { skillKey } = learningSkill;
  const mode = getTrainingMode();
  if (!canTrain(item, actor, skillKey, mode)) return;

  const run = await prepareRun(flow, item, actor);
  const baseState = convertRun(flow, item, actor, { run, skillKey, mode });
  const roll = await rollCheck(flow, item, actor, { learningSkill, baseState });
  if (!roll) return;

  const { message, total, apBonus } = roll;
  const attempt = { skillKey, mode, baseState, total, apBonus };
  const { html, rerollData } = await resolveAttempt(flow, item, actor, attempt);
  await attachProgressionBlock(message, html);
  if (rerollData) await markNarutoRollRerollable(message, actor, flow.rerollSource, rerollData);
  return { message };
}

function canTrain(item, actor, skillKey, mode) {
  if (num(actor.system.skills?.[skillKey]?.rank) < 1) {
    ui.notifications.warn(
      game.i18n.format("NarutoD20.Notifications.SkillRankRequired", {
        actor: actor.name,
        skill: skillLabel(skillKey),
        name: item.name,
      }),
    );
    return false;
  }

  const requiredChakra = trainingChakraCost(actor, requiredTrainingBlocks(mode));
  if (!canPayTrainingChakra(actor, requiredChakra)) {
    warnInsufficientTrainingChakra(actor, requiredChakra);
    return false;
  }

  return true;
}

/** The stored run, after the rules for changing technique and for a long interruption. */
async function prepareRun(flow, item, actor) {
  const run = await switchTechnique(flow, item, actor);
  return expireInterruptedRun(flow, item, run);
}

/** Failure Insight belongs to one technique at a time: training another one loses it. */
async function switchTechnique(flow, item, actor) {
  const run = storedRun(flow, item);
  const currentId = foundry.utils.getProperty(actor, flow.currentTechniquePath);
  if (currentId === item.id) return { ...run };

  if (currentId) {
    const previous = actor.items.get(currentId);
    for (const technique of [previous, item]) {
      if (technique?.system?.[flow.runKey]?.failureInsight) {
        await technique.update(runUpdate(flow, { failureInsight: 0 }));
      }
    }
  }

  await actor.update({ [flow.currentTechniquePath]: item.id });
  return { ...run, failureInsight: 0 };
}

async function expireInterruptedRun(flow, item, run) {
  const lastTrainingAt = num(run.lastTrainingAt);
  if (!lastTrainingAt || trainingTimestamp() - lastTrainingAt <= TRAINING_INTERRUPTION_SECONDS) {
    return run;
  }

  const cleared = { ...EMPTY_RUN, lastTrainingAt: 0 };
  await item.update(runUpdate(flow, cleared));
  await postTrainingCard(item.actor, {
    title: game.i18n.format(`${flow.cards}.TrainingInterruptedTitle`, { name: item.name }),
    cssClass: "failed",
    lead: game.i18n.localize(`${flow.cards}.TrainingInterruptedLead`),
  });
  return { ...run, ...cleared };
}

async function rollCheck(flow, item, actor, { learningSkill, baseState }) {
  const checkParts = flow.checkParts(item, actor, learningSkill);
  if (!checkParts) {
    ui.notifications.warn(
      game.i18n.format("NarutoD20.Notifications.LearnDataNotReady", {
        actor: actor.name,
        skill: learningSkill.skillKey,
      }),
    );
    return null;
  }

  const failureInsight = clampInsight(baseState.failureInsight);
  // A committed Action Point reuses the same rolled value on every attempt of the run.
  const apBonus = Math.max(0, num(baseState.actionPointBonus));
  const parts = [...checkParts];
  if (failureInsight > 0) parts.push(`${failureInsight}[Failure Insight]`);
  if (apBonus > 0) parts.push(`${apBonus}[Action Point]`);
  parts.push(...(flow.penaltyParts?.(item) ?? []));

  // PF1e's roll dialog exposes Take 10/20 together and does not
  // pass through a button override. Rules disallow Take 20; GMs must enforce
  // that table rule until we replace this with a custom dialog.
  const result = await rollD20Check({
    flavor: game.i18n.format(`${flow.cards}.Flavor`, {
      name: item.name,
      ...flow.textData?.(item),
    }),
    parts,
    rollData: actor.getRollData?.() ?? {},
    speaker: ChatMessage.implementation.getSpeaker({ actor }),
    dc: flow.learnDC(item),
  });
  if (!result) return null;

  const { total } = result.roll;
  if (!Number.isFinite(total)) {
    ui.notifications.warn(
      game.i18n.format("NarutoD20.Notifications.CouldNotReadRoll", { name: item.name }),
    );
    return null;
  }

  return { total, apBonus, message: result.message };
}

/**
 * Apply an attempt, from the run as it was before it and the total rolled. A
 * reroll or an Action Point calls it again with another total. Returns the block
 * for the roll card and, while the run is open, the data to alter it later.
 */
async function resolveAttempt(flow, item, actor, { apRollText = "", ...attempt }) {
  const result = buildAttemptResult(flow, item, actor, attempt);
  const deduction = await applyTrainingChakraDeduction(actor, result.chakraCost);
  const now = trainingTimestamp();
  await saveAttempt(flow, item, actor, result, now);

  return {
    html: await renderProgressionBlock(attemptCard(flow, result, deduction, apRollText)),
    rerollData: result.runEnded ? null : buildRerollData(item, attempt, result, deduction, now),
  };
}

export function buildAttemptResult(
  flow,
  item,
  actor,
  { skillKey, mode, baseState, total, apBonus = 0 },
) {
  const learnDC = flow.learnDC(item);
  const targetProgress = runTarget(flow, item, mode);
  const maxAttempts = flow.maxAttempts(item, actor, skillKey);
  const attemptsUsed = num(baseState.attemptsUsed) + 1;
  const margin = total - learnDC;
  const success = margin >= 0;
  const trainingBlocks = trainingBlocksForRoll(item.system.rank, mode, margin);
  const chakraCost = trainingChakraCost(actor, chargedTrainingBlocks(mode, trainingBlocks));

  const award = success ? marginAward(margin, mode) : 0;
  let progress = num(baseState.progress);
  if (success) progress = Math.min(targetProgress, progress + award);
  const completed = success && progress >= targetProgress;
  const resetRun = !completed && mode === PROGRESSION_MODES.STANDARD && attemptsUsed >= maxAttempts;
  const runEnded = completed || resetRun;

  let failureInsight = clampInsight(baseState.failureInsight);
  if (!success) failureInsight = clampInsight(failureInsight + 1);

  return {
    mode,
    total,
    apBonus,
    learnDC,
    targetProgress,
    maxAttempts,
    attemptsUsed,
    success,
    trainingBlocks,
    chakraCost,
    totalTrainingBlocks: num(baseState.trainingBlocks) + trainingBlocks,
    totalChakraSpent: num(baseState.chakraSpent) + chakraCost,
    progress: resetRun ? 0 : progress,
    nextFailureInsight: runEnded ? 0 : failureInsight,
    completed,
    resetRun,
    runEnded,
    award,
    // AP persists through the run, clears at run end (no refund).
    nextApBonus: runEnded ? 0 : apBonus,
    finalAttemptsUsed: resetRun ? 0 : attemptsUsed,
    // Read now: saving the attempt may change what the item says.
    textData: flow.textData?.(item) ?? {},
  };
}

async function saveAttempt(flow, item, actor, result, now) {
  const { mode } = result;
  await item.update({
    ...runUpdate(flow, {
      mode,
      successesOverride: trainingTargetOverride(storedRun(flow, item), mode, item.system.rank),
      progress: result.progress,
      attemptsUsed: result.finalAttemptsUsed,
      failureInsight: result.nextFailureInsight,
      trainingBlocks: result.totalTrainingBlocks,
      chakraSpent: result.totalChakraSpent,
      lastTrainingAt: now,
      actionPointBonus: result.nextApBonus,
    }),
    ...flow.outcome(item, result),
  });
  if (result.completed) await actor.update({ [flow.currentTechniquePath]: null });
}

// ── Cards ───────────────────────────────────────────────────────────────────

const blockUnit = (count) =>
  game.i18n.localize(count === 1 ? "NarutoD20.Cards.Block" : "NarutoD20.Cards.Blocks");

/** Texts of an attempt's block. The roll card's flavor already names the technique. */
function attemptCard(flow, result, deduction, apRollText) {
  const text = (key, data) => game.i18n.format(`${flow.cards}.${key}`, data);
  const { trainingBlocks: blocks, attemptsUsed: used, maxAttempts: max } = result;
  const training = {
    blocks,
    unit: blockUnit(blocks),
    chakra: deduction.deducted
      ? text("ChakraDeducted", { cost: result.chakraCost, deducted: deduction.deducted })
      : `${result.chakraCost}`,
  };
  const progress = { progress: result.progress, target: result.targetProgress };
  const check = {
    ...result.textData,
    ...progress,
    ap: apRollText ? `${apRollText} → ` : "",
    total: result.total,
    dc: result.learnDC,
    used,
    max,
  };

  if (result.runEnded) {
    return {
      cssClass: result.completed ? "success" : "failed",
      lead: text(result.completed ? flow.completedLead : "CheckReset", check),
      footer: text("TrainingFooter", training),
    };
  }

  return {
    cssClass: result.success ? "success" : "failed",
    lead: text("CheckResult", {
      ...check,
      result: result.success
        ? text("ResultSuccess", { award: result.award })
        : text("ResultFailure", { insight: result.nextFailureInsight }),
    }),
    footer: text("AttemptFooter", {
      ...training,
      ...progress,
      attempts:
        result.mode === PROGRESSION_MODES.FOUR_HOUR_BLOCKS
          ? text("BlocksCount", { count: used, unit: blockUnit(used) })
          : text("AttemptsCount", { used, max }),
    }),
  };
}

/** Sentinel class so re-appending the block onto a message is idempotent. */
const PROGRESSION_BLOCK_CLASS = "naruto-learn-progression";

/**
 * Render the progression result as PF1e-style property groups (`item-notes.hbs`)
 * to be appended onto the roll card's content — mirroring how native skill
 * checks render footnotes/info. `lead` becomes the "Info" group; `footer` is
 * split into a "Training" group of tags. Wrapped in a sentinel container.
 */
async function renderProgressionBlock({ lead = "", footer = "", cssClass = "" }) {
  const groups = [];

  if (lead) {
    groups.push(
      await foundry.applications.handlebars.renderTemplate(
        "systems/pf1/templates/chat/parts/item-notes.hbs",
        {
          header: game.i18n.localize("PF1.InfoShort"),
          notes: [{ text: lead }],
          css: "info-properties",
          cssExtra: "general-notes",
        },
      ),
    );
  }

  const footerTags = String(footer)
    .split(/;\s*/)
    .map((part) => part.trim().replace(/\.$/, "").trim())
    .filter(Boolean)
    .map((text) => ({ text }));
  if (footerTags.length) {
    groups.push(
      await foundry.applications.handlebars.renderTemplate(
        "systems/pf1/templates/chat/parts/item-notes.hbs",
        {
          header: game.i18n.localize("NarutoD20.Cards.TrainingHeader"),
          notes: footerTags,
          css: "training-properties",
          cssExtra: "general-notes",
        },
      ),
    );
  }

  return `<div class="${PROGRESSION_BLOCK_CLASS} ${cssClass}">${groups.join("")}</div>`;
}

/**
 * Append `blockHtml` onto a message's existing content, first stripping any
 * previously appended progression block so repeated updates stay idempotent.
 */
function spliceProgressionBlock(currentContent, blockHtml) {
  const content = String(currentContent ?? "").replace(
    new RegExp(`<div class="${PROGRESSION_BLOCK_CLASS}[\\s\\S]*$`),
    "",
  );
  return `${content}${blockHtml}`;
}

/**
 * Add the progress of a rolled attempt to its card. Foundry only draws the roll
 * of a message without content of its own, so the roll goes in with the block.
 */
async function attachProgressionBlock(message, blockHtml) {
  let content = String(message.content ?? "");
  if (!content.includes("<")) {
    const rolls = await Promise.all(message.rolls.map((roll) => roll.render({ message })));
    content = rolls.join("");
  }
  await message.update({ content: spliceProgressionBlock(content, blockHtml) });
}

/**
 * Post a card of its own, for what happens without a roll: learning through
 * Empathy, a discipline with no skill, or interrupted training.
 */
export async function postTrainingCard(actor, { title, lead = "", cssClass = "" }) {
  const content = await foundry.applications.handlebars.renderTemplate(
    `modules/${MODULE_ID}/templates/chat/learning-result.hbs`,
    { title, lead, cssClass },
  );
  return ChatMessage.create(
    applyChatVisibility({
      speaker: ChatMessage.implementation.getSpeaker({ actor }),
      content,
    }),
  );
}

// ── Reroll and Action Point ─────────────────────────────────────────────────

function buildRerollData(item, { skillKey, mode, baseState, apBonus }, result, deduction, now) {
  return {
    progression: {
      itemId: item.id,
      skillKey,
      mode,
      baseState: foundry.utils.deepClone(baseState),
      apBonus,
      deducted: {
        fromTemp: deduction.fromTemp,
        fromPool: deduction.fromPool,
        fromGrants: deduction.fromGrants,
      },
      result: {
        progress: result.progress,
        attemptsUsed: result.finalAttemptsUsed,
        failureInsight: result.nextFailureInsight,
        lastTrainingAt: now,
      },
    },
  };
}

/** The attempt behind a card, or null when it is not the technique's latest one. */
function alterableAttempt(flow, { flags, actor } = {}) {
  const progression = flags?.progression;
  const item = progression && actor?.isOwner ? actor.items.get(progression.itemId) : null;
  if (!item) return null;

  const run = storedRun(flow, item);
  if (flow.isClosed?.(run)) return null;
  const expected = { ...progression.result, actionPointBonus: progression.apBonus };
  const unchanged = [
    "progress",
    "attemptsUsed",
    "failureInsight",
    "lastTrainingAt",
    "actionPointBonus",
  ].every((field) => num(run[field]) === num(expected[field]));
  return unchanged ? { progression, item } : null;
}

const availableActionPoints = (actor) => num(foundry.utils.getProperty(actor, actionPointsPath));

function canAddActionPoint(flow, ctx) {
  const attempt = alterableAttempt(flow, ctx);
  if (!attempt || num(attempt.progression.apBonus) > 0) return false;
  return availableActionPoints(ctx.actor) >= 1;
}

/** Resolve again an attempt whose cost was given back. Returns the new block. */
async function replayAttempt(flow, actor, { progression, item }, changes) {
  const { skillKey, mode, baseState } = progression;
  const apBonus = num(progression.apBonus);
  const attempt = { skillKey, mode, baseState, apBonus, ...changes };
  return (await resolveAttempt(flow, item, actor, attempt)).html;
}

/** Returns the whole content of the card: the two rolls and the new block. */
async function applyReroll(flow, ctx, { keptRoll, baseContent }) {
  const attempt = alterableAttempt(flow, ctx);
  if (!attempt) {
    ui.notifications.warn(game.i18n.localize("NarutoD20.Reroll.CannotReroll"));
    return false;
  }
  await refundChakra(ctx.actor, attempt.progression.deducted);
  const html = await replayAttempt(flow, ctx.actor, attempt, { total: num(keptRoll.total) });
  return `${baseContent}${html}`;
}

async function addActionPoint(flow, message, ctx) {
  if (!canAddActionPoint(flow, ctx)) {
    ui.notifications.warn(game.i18n.localize("NarutoD20.Reroll.CannotAddActionPoint"));
    return;
  }
  const oldRoll = message.rolls?.[0];
  if (!oldRoll) return;

  const { actor } = ctx;
  const attempt = alterableAttempt(flow, ctx);
  const apRoll = new Roll("1d6");
  await apRoll.evaluate({ allowInteractive: false });
  const apBonus = Math.max(0, num(apRoll.total));
  const total = num(oldRoll.total) + apBonus;

  await refundChakra(actor, attempt.progression.deducted);
  await actor.update({ [actionPointsPath]: availableActionPoints(actor) - 1 });
  const html = await replayAttempt(flow, actor, attempt, {
    total,
    apBonus,
    apRollText: game.i18n.format(`${flow.cards}.ActionPointRollText`, { value: apBonus }),
  });

  const apContent = await buildActionPointContent({ oldRoll, apRoll, apBonus, total });
  await message.update({
    content: `${apContent}${html}`,
    rolls: [oldRoll, apRoll],
    flags: buildActionPointFlags(message, apBonus),
  });
}

/** Let the flow's roll cards be rerolled or take an Action Point from their menu. */
export function registerTrainingReroll(flow) {
  registerNarutoRerollHandler(flow.rerollSource, {
    canAlter: (_message, ctx) => !!alterableAttempt(flow, ctx),
    canAddActionPoint: (_message, ctx) => canAddActionPoint(flow, ctx),
    addActionPoint: (message, ctx) => addActionPoint(flow, message, ctx),
    applyReroll: (_message, ctx, data) => applyReroll(flow, ctx, data),
  });
}
