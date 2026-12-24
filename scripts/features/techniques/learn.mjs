import { MODULE_ID, TECHNIQUE_ITEM_TYPE } from "../../core/constants.mjs";
import {
  actionPointsPath,
  epsPath,
  learningCurrentTechniqueIdPath,
} from "../../core/flag-paths.mjs";
import { chatVisibilityFrom } from "../chat/visibility.mjs";
import { markNarutoRollRerollable } from "../chat/rerolls.mjs";
import { normalizeActionIds } from "./action-ids.mjs";
import { buildLearnCheckBreakdown } from "../chakra/bonus-sources.mjs";
import {
  canonicalizeDisciplineName,
  DISCIPLINE_LABEL_KEYS,
  DISCIPLINE_SKILL_MAP,
  LEARN_KEYS,
  LEARN_DISCIPLINES,
} from "../actor-stats/skills.mjs";
import {
  PROGRESSION_MODES,
  applyTrainingChakraDeduction,
  blockUnit,
  buildProgressionRollRerollData,
  canPayTrainingChakra,
  characterLevel,
  getMaxAttempts,
  getTrainingMode,
  marginAward,
  chargedTrainingBlocks,
  convertTrainingState,
  derivedTrainingTarget,
  postProgressionCard,
  registerProgressionRollReroll,
  renderProgressionBlock,
  rollTotal,
  spliceProgressionBlock,
  trainingBlocksForRoll,
  requiredTrainingBlocks,
  trainingChakraCost,
  trainingTarget,
  trainingTargetOverride,
  trainingTimestamp,
  warnInsufficientTrainingChakra,
} from "../../data/training-progression.mjs";

// Back-compat re-exports: external call sites and the mastery flow reuse these.
export { getMaxAttempts as getLearningMaxAttempts };

export function getTechniqueLearningMaxAttempts(item, actor, skillKey) {
  const base = getMaxAttempts(actor, skillKey);
  if (base === null) return null;
  const discipline = item.system?.discipline;
  if (DISCIPLINE_SKILL_MAP[discipline] !== skillKey) return base;
  return Math.max(
    1,
    base + (Number(actor.flags?.[MODULE_ID]?.learn?.[skillKey]?.attemptsBonus) || 0),
  );
}
export const LEARNING_MODES = PROGRESSION_MODES;

const TRAINING_SUBTYPE_SEPARATOR_RE = /\s*(?:,|\/|\bor\b)\s*/i;
const HACHIMON_TONKOU_DISCIPLINE = "Hachimon Tonkou";

/** Learn-flow Action-Point card config for the shared progression engine. */
const LEARN_CARD_CONFIG = {
  flagKey: "learn",
  actionPointsPath,
  apRollTextKey: "NarutoD20.Cards.Learn.ActionPointRollText",
  getState: (item) => item.system.learning ?? {},
  isClosed: (state) => state.learned === true,
  resolveAttempt: (item, actor, opts) => resolveLearnAttempt(item, actor, opts),
};
const LEARN_REROLL_SOURCE = "learn-attempt";

function postLearningCard(actor, item, opts) {
  return postProgressionCard(actor, item, { ...opts, flagKey: "learn" });
}

/** What the rules ask of a technique, whatever the mode. */
function learningRequirement(item) {
  return {
    rank: Math.max(1, Number(item.system.rank ?? 1) || 1),
    successes: Math.max(1, Number(item.system.derived?.successes ?? 1) || 1),
  };
}

/** Target progress required to learn, in the units of `mode`. A GM override wins. */
export function getLearningTargetProgress(item, mode = getTrainingMode()) {
  return trainingTarget(item.system.learning, mode, learningRequirement(item));
}

function localizeDiscipline(discipline) {
  const key = DISCIPLINE_LABEL_KEYS[discipline];
  return key ? game.i18n.localize(key) : discipline;
}

function parseTrainingSubtypeOptions(subtype) {
  const text = String(subtype ?? "").trim();
  if (!text) return [];

  const seen = new Set();
  const options = [];
  for (const part of text.split(TRAINING_SUBTYPE_SEPARATOR_RE)) {
    const discipline = canonicalizeDisciplineName(part);
    if (!discipline || !DISCIPLINE_SKILL_MAP[discipline] || seen.has(discipline)) continue;
    seen.add(discipline);
    options.push(discipline);
  }
  return options;
}

function getTrainingDisciplineOptions(item) {
  const options = parseTrainingSubtypeOptions(item.system?.subtype);
  return options.length ? options : [...LEARN_DISCIPLINES];
}

function baseLearnCheckTotal(actor, skillKey) {
  const data = actor?.flags?.[MODULE_ID]?.learn?.[skillKey];
  if (!data) return null;
  return (Number(data.base ?? 0) || 0) + (Number(data.abilityMod ?? 0) || 0);
}

function resolveBestHachimonLearnSkill(actor) {
  if (!actor) return null;

  let best = null;
  for (const skillKey of LEARN_KEYS) {
    const total = baseLearnCheckTotal(actor, skillKey);
    if (total === null) continue;

    const rank = Number(actor.system?.skills?.[skillKey]?.rank ?? 0) || 0;
    const attempts = getMaxAttempts(actor, skillKey) ?? 0;
    const candidate = { skillKey, total, attempts, trained: rank >= 1 };
    if (
      !best ||
      (candidate.trained && !best.trained) ||
      (candidate.trained === best.trained && candidate.total > best.total) ||
      (candidate.trained === best.trained &&
        candidate.total === best.total &&
        candidate.attempts > best.attempts)
    ) {
      best = candidate;
    }
  }

  return best?.skillKey ?? null;
}

export function getTechniqueLearningResolution(item, actor = null) {
  const discipline = item.system?.discipline ?? "";
  if (discipline === HACHIMON_TONKOU_DISCIPLINE) {
    return {
      discipline,
      skillKey: resolveBestHachimonLearnSkill(actor),
      options: [...LEARN_DISCIPLINES],
      requiresChoice: false,
      requiresSkill: true,
      hachimonTonkou: true,
    };
  }

  if (discipline !== "Training") {
    const skillKey = DISCIPLINE_SKILL_MAP[discipline];
    return {
      discipline,
      skillKey,
      options: skillKey ? [discipline] : [],
      requiresChoice: false,
      requiresSkill: false,
    };
  }

  const options = getTrainingDisciplineOptions(item);
  const stored = canonicalizeDisciplineName(item.system?.learning?.selectedDiscipline);
  if (stored && options.includes(stored)) {
    return {
      discipline: stored,
      skillKey: DISCIPLINE_SKILL_MAP[stored],
      options,
      requiresChoice: false,
      requiresSkill: true,
    };
  }

  if (options.length === 1) {
    const resolved = options[0];
    return {
      discipline: resolved,
      skillKey: DISCIPLINE_SKILL_MAP[resolved],
      options,
      requiresChoice: false,
      requiresSkill: true,
    };
  }

  return {
    discipline: null,
    skillKey: null,
    options,
    requiresChoice: true,
    requiresSkill: true,
  };
}

async function promptTrainingDisciplineChoice(item, options) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    const selected = options[0] ?? "";
    const content = `
      <form class="naruto-training-discipline-choice">
        <p>${game.i18n.localize("NarutoD20.Cards.Learn.TrainingDisciplinePrompt")}</p>
        ${options
          .map(
            (discipline, index) => `
              <label class="checkbox">
                <input type="radio" name="training-discipline" value="${discipline}" ${index === 0 ? "checked" : ""}>
                ${localizeDiscipline(discipline)}
              </label>
            `,
          )
          .join("")}
      </form>
    `;

    new Dialog({
      title: game.i18n.format("NarutoD20.App.ChooseLearnDiscipline", { name: item.name }),
      content,
      buttons: {
        roll: {
          label: game.i18n.localize("PF1.Roll"),
          callback: (html) => {
            const value =
              html.find("input[name='training-discipline']:checked").val() || selected || null;
            finish(canonicalizeDisciplineName(value));
          },
        },
        cancel: {
          label: game.i18n.localize("Cancel"),
          callback: () => finish(null),
        },
      },
      default: "roll",
      close: () => finish(null),
    }).render(true);
  });
}

export async function resolveTechniqueLearningSkill(item, actor = null) {
  const resolution = getTechniqueLearningResolution(item, actor);
  if (!resolution.requiresChoice) return resolution;

  const chosen = await promptTrainingDisciplineChoice(item, resolution.options);
  if (!chosen) return null;

  await item.update({ "system.learning.selectedDiscipline": chosen });
  return {
    discipline: chosen,
    skillKey: DISCIPLINE_SKILL_MAP[chosen],
    options: resolution.options,
    requiresChoice: false,
    requiresSkill: true,
  };
}

export function isTechniqueEffectivelyLearned(item) {
  const learning = item.system.learning ?? {};
  const resolution = getTechniqueLearningResolution(item);
  return (
    learning.learned === true ||
    (!resolution.requiresChoice && !resolution.requiresSkill && !resolution.skillKey)
  );
}

/** Check linked items against the actor's copies, including their learned state and mastery. */
export async function findMissingPrerequisites(
  item,
  actor,
  { resolve = globalThis.fromUuid } = {},
) {
  if (item.actor && item.system.learning?.ignorePrerequisites === true) return [];
  const missing = [];
  for (const link of item.system.links?.prerequisites ?? []) {
    let source = null;
    try {
      source = await resolve(link.uuid);
    } catch {
      // A broken link must not silently allow learning.
    }
    const identity = new Set(
      [
        link.uuid,
        source?.uuid,
        source?._stats?.compendiumSource,
        source?.flags?.core?.sourceId,
      ].filter(Boolean),
    );
    const candidates = Array.from(actor.items ?? []).filter((owned) => {
      if (source && owned.type !== source.type) return false;
      const origins = [
        owned.uuid,
        owned._stats?.compendiumSource,
        owned.flags?.core?.sourceId,
      ].filter(Boolean);
      if (origins.some((id) => identity.has(id))) return true;
      // PF1e feats can be imported from different compendia under the same name.
      if (
        source?.type === "feat" &&
        owned.name?.trim().toLowerCase() === source.name?.trim().toLowerCase()
      ) {
        return true;
      }
      // Older imported items may lack provenance; keep technique sources distinct.
      return (
        source &&
        !owned._stats?.compendiumSource &&
        !owned.flags?.core?.sourceId &&
        owned.name === source.name
      );
    });
    const required = Math.max(0, Math.min(5, Math.floor(Number(link.minimumMastery) || 0)));
    const satisfied = candidates.some((owned) => {
      if (owned.type === TECHNIQUE_ITEM_TYPE) {
        return (
          isTechniqueEffectivelyLearned(owned) && (Number(owned.system.mastery) || 0) >= required
        );
      }
      return required === 0;
    });
    if (!satisfied) missing.push({ name: link.name || source?.name || link.uuid, required });
  }
  return missing;
}

async function validatePrerequisites(item, actor) {
  const missing = await findMissingPrerequisites(item, actor);
  if (!missing.length) return true;
  const names = missing
    .map(({ name, required }) =>
      required
        ? `${name} (${game.i18n.localize("NarutoD20.Links.Prerequisites.Mastery")} ${required})`
        : name,
    )
    .join(", ");
  ui.notifications.warn(
    game.i18n.format("NarutoD20.Links.Prerequisites.Missing", {
      name: item.name,
      prerequisites: names,
    }),
  );
  return false;
}

export function buildLearningView(item, actor, mode = getTrainingMode()) {
  const resolution = getTechniqueLearningResolution(item, actor);
  const skillKey = resolution.skillKey;
  const maxAttempts = getTechniqueLearningMaxAttempts(item, actor, skillKey);
  const learning = convertTrainingState(item.system.learning ?? {}, mode, {
    ...learningRequirement(item),
    maxAttempts,
  });
  const targetProgress = getLearningTargetProgress(item, mode);
  const progress = Math.min(Number(learning.progress ?? 0) || 0, targetProgress);
  const attemptsUsed = Number(learning.attemptsUsed ?? 0) || 0;
  const failureInsight = Number(learning.failureInsight ?? 0) || 0;
  const trainingBlocks = Number(learning.trainingBlocks ?? 0) || 0;
  const chakraSpent = Number(learning.chakraSpent ?? 0) || 0;
  const lastTrainingAt = Number(learning.lastTrainingAt ?? 0) || 0;

  return {
    learned: learning.learned === true,
    learnedViaEmpathy: learning.learnedViaEmpathy === true,
    effectivelyLearned:
      learning.learned === true ||
      (!resolution.requiresChoice && !resolution.requiresSkill && !skillKey),
    progress,
    attemptsUsed,
    failureInsight,
    trainingBlocks,
    trainingDays: trainingBlocks / 2,
    chakraSpent,
    lastTrainingAt,
    actionPointBonus: Number(learning.actionPointBonus ?? 0) || 0,
    selectedDiscipline: resolution.discipline,
    selectedDisciplineLabel: resolution.discipline ? localizeDiscipline(resolution.discipline) : "",
    requiresDisciplineChoice: resolution.requiresChoice,
    expiresAt: lastTrainingAt ? lastTrainingAt + 30 * 24 * 60 * 60 : 0,
    targetProgress,
    requiredSuccesses: targetProgress,
    derivedSuccesses: derivedTrainingTarget(mode, learningRequirement(item)),
    successesOverride: learning.successesOverride ?? null,
    maxAttempts,
    mode,
    isFourHourBlocks: mode === PROGRESSION_MODES.FOUR_HOUR_BLOCKS,
    hasSkill: !!skillKey || resolution.requiresChoice || resolution.requiresSkill,
  };
}

async function resetFailureInsightForDifferentTechnique(actor, item, learning) {
  const currentId = foundry.utils.getProperty(actor, learningCurrentTechniqueIdPath);
  if (currentId === item.id) return { ...learning };

  if (currentId) {
    const previous = actor.items.get(currentId);
    if (previous?.system?.learning?.failureInsight) {
      await previous.update({ "system.learning.failureInsight": 0 });
    }
    if (item.system.learning?.failureInsight) {
      await item.update({ "system.learning.failureInsight": 0 });
    }
  }

  await actor.update({ [learningCurrentTechniqueIdPath]: item.id });
  return { ...learning, failureInsight: 0 };
}

async function expireInterruptedTraining(item, learning) {
  const lastTrainingAt = Number(learning.lastTrainingAt ?? 0) || 0;
  const now = trainingTimestamp();
  if (!lastTrainingAt || now - lastTrainingAt <= 30 * 24 * 60 * 60) {
    return { ...learning };
  }

  await item.update({
    "system.learning.progress": 0,
    "system.learning.attemptsUsed": 0,
    "system.learning.failureInsight": 0,
    "system.learning.trainingBlocks": 0,
    "system.learning.chakraSpent": 0,
    "system.learning.lastTrainingAt": 0,
    "system.learning.actionPointBonus": 0,
  });

  await postLearningCard(item.actor, item, {
    title: game.i18n.format("NarutoD20.Cards.Learn.TrainingInterruptedTitle", { name: item.name }),
    cssClass: "failed",
    lead: game.i18n.localize("NarutoD20.Cards.Learn.TrainingInterruptedLead"),
  });

  return {
    ...learning,
    progress: 0,
    attemptsUsed: 0,
    failureInsight: 0,
    trainingBlocks: 0,
    chakraSpent: 0,
    lastTrainingAt: 0,
    actionPointBonus: 0,
  };
}

export async function attemptLearnTechnique(item) {
  const actor = validateLearningActor(item);
  if (!actor) return;

  const learning = item.system.learning ?? {};
  if (!validateLearningState(item, actor, learning)) return;
  if (!(await validatePrerequisites(item, actor))) return;

  const learningSkill = await resolveTechniqueLearningSkill(item, actor);
  if (!learningSkill) return;

  const { skillKey } = learningSkill;
  if (!skillKey) {
    await learnUnmappedTechnique(item, actor, learning);
    return;
  }

  const mode = getTrainingMode();
  if (!validateLearningSkillAndChakra(item, actor, skillKey, mode)) return;

  const storedLearning = await prepareActiveLearning(actor, item, learning);
  const activeLearning = convertTrainingState(storedLearning, mode, {
    ...learningRequirement(item),
    maxAttempts: getTechniqueLearningMaxAttempts(item, actor, skillKey),
  });
  const roll = await rollLearnCheck(item, actor, learningSkill, activeLearning);
  if (!roll) return;

  await resolveLearnAttempt(item, actor, {
    skillKey,
    mode,
    baseState: activeLearning,
    total: roll.total,
    apBonus: roll.apBonus,
    rollMessage: roll.message,
  });
}

/**
 * Learn a technique by spending Empathy Points instead of training.
 *
 * Copies `srcItem` onto `actor`, flags it as learned (via Empathy), and deducts
 * a number of Empathy Points equal to the technique's skill threshold. Used by
 * the Empathy-mode technique browser opened from the Chakra tab.
 */
export async function learnTechniqueViaEmpathy(actor, srcItem) {
  if (!actor?.isOwner) {
    ui.notifications.warn(
      game.i18n.format("NarutoD20.Notifications.NoPermissionUpdate", { actor: actor?.name ?? "" }),
    );
    return;
  }
  if (!srcItem || srcItem.type !== TECHNIQUE_ITEM_TYPE) return;
  if (!(await validatePrerequisites(srcItem, actor))) return;

  const existing = actor.items.find(
    (i) => i.type === TECHNIQUE_ITEM_TYPE && i.name === srcItem.name,
  );
  if (existing) {
    ui.notifications.warn(
      game.i18n.format("NarutoD20.Notifications.AlreadyOwnedTechnique", {
        actor: actor.name,
        name: srcItem.name,
      }),
    );
    return;
  }

  const threshold = Math.max(0, Number(srcItem.system?.derived?.empathyCost ?? 0) || 0);
  const currentEps = Number(foundry.utils.getProperty(actor, epsPath) ?? 0) || 0;
  if (currentEps < threshold) {
    ui.notifications.warn(
      game.i18n.format("NarutoD20.Notifications.NotEnoughEmpathy", {
        actor: actor.name,
        name: srcItem.name,
        cost: threshold,
        have: currentEps,
      }),
    );
    return;
  }

  const itemData = srcItem.toObject();
  const { actions, changed } = normalizeActionIds(itemData.system?.actions);
  if (changed) itemData.system.actions = actions;
  const mode = srcItem.system.learning?.mode || getTrainingMode();
  itemData.system.learning = {
    ...(itemData.system.learning ?? {}),
    learned: true,
    learnedViaEmpathy: true,
    mode,
    progress: getLearningTargetProgress(srcItem, mode),
  };

  const [created] = await actor.createEmbeddedDocuments("Item", [itemData]);
  const remaining = currentEps - threshold;
  await actor.update({ [epsPath]: remaining });

  await postLearningCard(actor, created ?? srcItem, {
    title: game.i18n.format("NarutoD20.Cards.Learn.LearnedViaEmpathyTitle", { name: srcItem.name }),
    cssClass: "success",
    lead: game.i18n.format("NarutoD20.Cards.Learn.EmpathyLead", {
      cost: threshold,
      remaining,
    }),
  });
}

function validateLearningActor(item) {
  const actor = item.actor;
  if (!actor) {
    ui.notifications.warn(game.i18n.localize("NarutoD20.Notifications.EquipToLearn"));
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

function validateLearningState(item, actor, learning) {
  if (learning.learned) {
    ui.notifications.info(
      game.i18n.format("NarutoD20.Notifications.AlreadyLearned", { name: item.name }),
    );
    return false;
  }

  const rank = Number(item.system.rank ?? 1) || 1;
  const level = characterLevel(actor);
  const skillKey = DISCIPLINE_SKILL_MAP[item.system.discipline];
  const rankBonus = Math.max(
    0,
    Number(actor.flags?.[MODULE_ID]?.learn?.[skillKey]?.rankBonus) || 0,
  );
  if (rank > level + rankBonus) {
    ui.notifications.warn(
      game.i18n.format("NarutoD20.Notifications.RankTooHigh", {
        name: item.name,
        rank,
        actor: actor.name,
        level: level + rankBonus,
      }),
    );
    return false;
  }

  return true;
}

async function learnUnmappedTechnique(item, actor, learning) {
  const mode = learning.mode || getTrainingMode();
  await item.update({
    "system.learning.learned": true,
    "system.learning.mode": mode,
    "system.learning.progress": getLearningTargetProgress(item, mode),
    "system.learning.attemptsUsed": learning.attemptsUsed ?? 0,
    "system.learning.failureInsight": 0,
  });
  await actor.update({ [learningCurrentTechniqueIdPath]: null });
  await postLearningCard(actor, item, {
    title: game.i18n.format("NarutoD20.Cards.Learn.LearnedTitle", { name: item.name }),
    cssClass: "success",
    lead: game.i18n.format("NarutoD20.Cards.Learn.NoSkillLead", {
      discipline:
        item.system.discipline || game.i18n.localize("NarutoD20.Cards.Learn.UnmappedDiscipline"),
    }),
  });
}

function validateLearningSkillAndChakra(item, actor, skillKey, mode) {
  const ranks = Number(actor.system.skills?.[skillKey]?.rank ?? 0) || 0;
  if (ranks < 1) {
    ui.notifications.warn(
      game.i18n.format("NarutoD20.Notifications.SkillRankRequired", {
        actor: actor.name,
        skill: pf1.config.skills?.[skillKey] ?? skillKey,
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

async function prepareActiveLearning(actor, item, learning) {
  const switchedLearning = await resetFailureInsightForDifferentTechnique(actor, item, learning);
  return expireInterruptedTraining(item, switchedLearning);
}

async function rollLearnCheck(item, actor, learningSkill, activeLearning) {
  const { skillKey } = learningSkill;
  const failureInsight = Math.min(5, Math.max(0, Number(activeLearning.failureInsight ?? 0) || 0));
  const apBonus = Math.max(0, Number(activeLearning.actionPointBonus ?? 0) || 0);
  const breakdown = buildLearnCheckBreakdown(actor, skillKey, {
    item,
    includeConditional: true,
    hachimonTonkou: learningSkill.hachimonTonkou === true,
  });
  if (!breakdown) {
    ui.notifications.warn(
      game.i18n.format("NarutoD20.Notifications.LearnDataNotReady", {
        actor: actor.name,
        skill: skillKey,
      }),
    );
    return null;
  }

  const parts = [...breakdown.parts];
  if (failureInsight > 0) parts.push(`${failureInsight}[Failure Insight]`);
  // A committed Action Point reuses the same rolled value on every attempt of the run.
  if (apBonus > 0) parts.push(`${apBonus}[Action Point]`);

  const learnDC = Number(item.system.derived?.learnDC ?? 10) || 10;
  // PF1e v11.11's d20Roll dialog exposes Take 10/20 together and does not
  // pass through a button override. Rules disallow Take 20; GMs must enforce
  // that table rule until we replace this with a custom dialog.
  const result = await pf1.dice.d20Roll({
    flavor: game.i18n.format("NarutoD20.Cards.Learn.Flavor", { name: item.name }),
    parts,
    rollData: actor.getRollData?.() ?? {},
    speaker: ChatMessage.implementation.getSpeaker({ actor }),
    dc: learnDC,
  });
  if (!result) return null;

  const total = rollTotal(result);
  if (!Number.isFinite(total)) {
    ui.notifications.warn(
      game.i18n.format("NarutoD20.Notifications.CouldNotReadRoll", { name: item.name }),
    );
    return null;
  }

  return { total, apBonus, rollVisibility: chatVisibilityFrom(result), message: result };
}

/**
 * Resolve one learn attempt from a *pre-attempt* learning snapshot and a total.
 * Extracted so the post-roll reroll / "Add Action Point" flows can replay the
 * same attempt with a different total. `apBonus` is the committed Action Point
 * value (0 = none), persisted to `actionPointBonus` so later rolls of the run
 * reuse it.
 *
 * Always returns `{ html, result }` (the rendered progression block). On the
 * initial roll (`rollMessage` given, `returnBlock` falsey) it also appends the
 * block onto the roll card and marks it rerollable, so a single card carries
 * both the roll and the progression info. The reroll / AP handlers pass
 * `returnBlock: true` and splice the block into their own message update.
 */
async function resolveLearnAttempt(
  item,
  actor,
  {
    skillKey,
    mode,
    baseState,
    total,
    apBonus = 0,
    apRollText = "",
    rollMessage = null,
    returnBlock = false,
  },
) {
  const result = buildLearnAttemptResult(item, actor, {
    skillKey,
    mode,
    baseLearning: baseState,
    total,
    apBonus,
  });
  const chakraDeduction = await applyTrainingChakraDeduction(actor, result.chakraCost);

  const now = trainingTimestamp();
  await persistLearnAttemptResult(item, actor, result, now);

  const html = await renderProgressionBlock(
    buildLearnAttemptCardParts(item, { result, chakraDeduction, apRollText }),
  );

  if (!returnBlock && rollMessage) {
    await rollMessage.update({ content: spliceProgressionBlock(rollMessage.content, html) });
    const rerollData = buildProgressionRollRerollData(item, actor, {
      skillKey,
      mode,
      baseState,
      result,
      chakraDeduction,
      now,
    });
    if (rerollData) {
      await markNarutoRollRerollable(rollMessage, actor, LEARN_REROLL_SOURCE, rerollData);
    }
  }

  return { html, result };
}

export function buildLearnAttemptResult(
  item,
  actor,
  { skillKey, mode, baseLearning, total, apBonus },
) {
  const learnDC = Number(item.system.derived?.learnDC ?? 10) || 10;
  const targetProgress = getLearningTargetProgress(item, mode);
  const maxAttempts = getTechniqueLearningMaxAttempts(item, actor, skillKey);
  const oldProgress = Number(baseLearning.progress ?? 0) || 0;
  const oldAttempts = Number(baseLearning.attemptsUsed ?? 0) || 0;
  const baseFailureInsight = Math.min(
    5,
    Math.max(0, Number(baseLearning.failureInsight ?? 0) || 0),
  );
  const attemptsUsed = oldAttempts + 1;
  const success = total >= learnDC;
  const margin = total - learnDC;
  const trainingBlocks = trainingBlocksForRoll(item.system.rank, mode, margin);
  const chakraCost = trainingChakraCost(actor, chargedTrainingBlocks(mode, trainingBlocks));

  let progress = oldProgress;
  let nextFailureInsight;
  let learned = false;
  let resetRun = false;
  let award = 0;

  if (success) {
    award = marginAward(margin, mode);
    progress = Math.min(targetProgress, oldProgress + award);
    learned = progress >= targetProgress;
    nextFailureInsight = learned ? 0 : baseFailureInsight;
  } else {
    nextFailureInsight = Math.min(5, baseFailureInsight + 1);
  }

  if (!learned && mode === PROGRESSION_MODES.STANDARD && attemptsUsed >= maxAttempts) {
    resetRun = true;
    progress = 0;
    nextFailureInsight = 0;
  }

  const runEnded = learned || resetRun;

  return {
    skillKey,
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
    totalTrainingBlocks: (Number(baseLearning.trainingBlocks ?? 0) || 0) + trainingBlocks,
    totalChakraSpent: (Number(baseLearning.chakraSpent ?? 0) || 0) + chakraCost,
    progress,
    nextFailureInsight,
    learned,
    resetRun,
    runEnded,
    award,
    // AP persists through the run, clears at run end (no refund).
    nextApBonus: runEnded ? 0 : apBonus,
    finalAttemptsUsed: resetRun ? 0 : attemptsUsed,
  };
}

async function persistLearnAttemptResult(item, actor, result, now) {
  await item.update({
    "system.learning.learned": result.learned,
    "system.learning.mode": result.mode,
    "system.learning.successesOverride": trainingTargetOverride(
      item.system.learning,
      result.mode,
      item.system.rank,
    ),
    "system.learning.progress": result.progress,
    "system.learning.attemptsUsed": result.finalAttemptsUsed,
    "system.learning.failureInsight": result.nextFailureInsight,
    "system.learning.trainingBlocks": result.totalTrainingBlocks,
    "system.learning.chakraSpent": result.totalChakraSpent,
    "system.learning.lastTrainingAt": now,
    "system.learning.actionPointBonus": result.nextApBonus,
  });

  if (result.learned) await actor.update({ [learningCurrentTechniqueIdPath]: null });
}

/** Build the title/lead/footer/cssClass for a learn attempt's progression block. */
function buildLearnAttemptCardParts(item, { result, chakraDeduction, apRollText }) {
  const apLine = apRollText ? `${apRollText} → ` : "";
  const chakraLine = chakraDeduction.deducted
    ? game.i18n.format("NarutoD20.Cards.Learn.ChakraDeducted", {
        cost: result.chakraCost,
        deducted: chakraDeduction.deducted,
      })
    : `${result.chakraCost}`;
  const blocksUnit = blockUnit(result.trainingBlocks);

  const trainingFooter = game.i18n.format("NarutoD20.Cards.Learn.TrainingFooter", {
    blocks: result.trainingBlocks,
    unit: blocksUnit,
    chakra: chakraLine,
  });

  if (result.learned) {
    return {
      title: game.i18n.format("NarutoD20.Cards.Learn.LearnedTitle", { name: item.name }),
      cssClass: "success",
      lead: game.i18n.format("NarutoD20.Cards.Learn.CheckProgress", {
        ap: apLine,
        total: result.total,
        dc: result.learnDC,
        progress: result.progress,
        target: result.targetProgress,
      }),
      footer: trainingFooter,
    };
  }

  if (result.resetRun) {
    return {
      title: game.i18n.format("NarutoD20.Cards.Learn.LearningFailedTitle", { name: item.name }),
      cssClass: "failed",
      lead: game.i18n.format("NarutoD20.Cards.Learn.CheckReset", {
        ap: apLine,
        total: result.total,
        dc: result.learnDC,
        used: result.attemptsUsed,
        max: result.maxAttempts,
      }),
      footer: trainingFooter,
    };
  }

  const attemptText =
    result.mode === PROGRESSION_MODES.FOUR_HOUR_BLOCKS
      ? game.i18n.format("NarutoD20.Cards.Learn.BlocksCount", {
          count: result.attemptsUsed,
          unit: blockUnit(result.attemptsUsed),
        })
      : game.i18n.format("NarutoD20.Cards.Learn.AttemptsCount", {
          used: result.attemptsUsed,
          max: result.maxAttempts,
        });
  const resultText = result.success
    ? game.i18n.format("NarutoD20.Cards.Learn.ResultSuccess", { award: result.award })
    : game.i18n.format("NarutoD20.Cards.Learn.ResultFailure", {
        insight: result.nextFailureInsight,
      });

  return {
    title: game.i18n.format("NarutoD20.Cards.Learn.LearningTitle", { name: item.name }),
    cssClass: result.success ? "success" : "failed",
    lead: game.i18n.format("NarutoD20.Cards.Learn.CheckResult", {
      ap: apLine,
      total: result.total,
      dc: result.learnDC,
      result: resultText,
    }),
    footer: game.i18n.format("NarutoD20.Cards.Learn.AttemptFooter", {
      progress: result.progress,
      target: result.targetProgress,
      attempts: attemptText,
      blocks: result.trainingBlocks,
      unit: blockUnit(result.trainingBlocks),
      chakra: chakraLine,
    }),
  };
}

/** Register the reroll / "Add Action Point" handlers on the learn roll card. */
export function registerLearnCardContextMenu() {
  registerProgressionRollReroll(LEARN_REROLL_SOURCE, LEARN_CARD_CONFIG);
}
