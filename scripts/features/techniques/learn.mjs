import { MODULE_ID, TECHNIQUE_ITEM_TYPE } from "../../core/constants.mjs";
import { epsPath, learningCurrentTechniqueIdPath } from "../../core/flag-paths.mjs";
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
  TRAINING_INTERRUPTION_SECONDS,
  getMaxAttempts,
  getTrainingMode,
} from "../../data/training-progression.mjs";
import {
  buildRunView,
  postTrainingCard,
  registerTrainingReroll,
  runTarget,
  runTrainingAttempt,
  runUpdate,
  trainingActor,
} from "./training-attempt.mjs";
import { characterLevel } from "../actor-stats/character-level.mjs";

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

/** What learning has of its own in the shared training sequence. */
export const LEARNING = {
  runKey: "learning",
  cards: "NarutoD20.Cards.Learn",
  completedLead: "CheckProgress",
  rerollSource: "learn-attempt",
  currentTechniquePath: learningCurrentTechniqueIdPath,
  requirement: (item) => ({
    rank: Math.max(1, Number(item.system.rank ?? 1) || 1),
    successes: Math.max(1, Number(item.system.derived?.successes ?? 1) || 1),
  }),
  maxAttempts: getTechniqueLearningMaxAttempts,
  learnDC: (item) => Number(item.system.derived?.learnDC ?? 10) || 10,
  checkParts: (item, actor, { skillKey, hachimonTonkou }) =>
    buildLearnCheckBreakdown(actor, skillKey, {
      item,
      includeConditional: true,
      hachimonTonkou: hachimonTonkou === true,
    })?.parts ?? null,
  isClosed: (run) => run.learned === true,
  outcome: (_item, { completed }) => runUpdate(LEARNING, { learned: completed }),
};

/** Target progress required to learn, in the units of `mode`. A GM override wins. */
export function getLearningTargetProgress(item, mode = getTrainingMode()) {
  return runTarget(LEARNING, item, mode);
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
  const { skillKey } = resolution;
  const learning = item.system.learning ?? {};
  const lastTrainingAt = Number(learning.lastTrainingAt ?? 0) || 0;

  return {
    ...buildRunView(LEARNING, item, actor, { skillKey, mode }),
    learned: learning.learned === true,
    learnedViaEmpathy: learning.learnedViaEmpathy === true,
    effectivelyLearned:
      learning.learned === true ||
      (!resolution.requiresChoice && !resolution.requiresSkill && !skillKey),
    lastTrainingAt,
    selectedDiscipline: resolution.discipline,
    selectedDisciplineLabel: resolution.discipline ? localizeDiscipline(resolution.discipline) : "",
    requiresDisciplineChoice: resolution.requiresChoice,
    expiresAt: lastTrainingAt ? lastTrainingAt + TRAINING_INTERRUPTION_SECONDS : 0,
    hasSkill: !!skillKey || resolution.requiresChoice || resolution.requiresSkill,
  };
}

export async function attemptLearnTechnique(item) {
  const actor = trainingActor(item, "NarutoD20.Notifications.EquipToLearn");
  if (!actor) return;

  const learning = item.system.learning ?? {};
  if (!validateLearningState(item, actor, learning)) return;
  if (!(await validatePrerequisites(item, actor))) return;

  const learningSkill = await resolveTechniqueLearningSkill(item, actor);
  if (!learningSkill) return;

  if (!learningSkill.skillKey) {
    await learnUnmappedTechnique(item, actor, learning);
    return;
  }

  await runTrainingAttempt(LEARNING, item, actor, learningSkill);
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

  await actor.createEmbeddedDocuments("Item", [itemData]);
  const remaining = currentEps - threshold;
  await actor.update({ [epsPath]: remaining });

  await postTrainingCard(actor, {
    title: game.i18n.format("NarutoD20.Cards.Learn.LearnedViaEmpathyTitle", { name: srcItem.name }),
    cssClass: "success",
    lead: game.i18n.format("NarutoD20.Cards.Learn.EmpathyLead", {
      cost: threshold,
      remaining,
    }),
  });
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
  await postTrainingCard(actor, {
    title: game.i18n.format("NarutoD20.Cards.Learn.LearnedTitle", { name: item.name }),
    cssClass: "success",
    lead: game.i18n.format("NarutoD20.Cards.Learn.NoSkillLead", {
      discipline:
        item.system.discipline || game.i18n.localize("NarutoD20.Cards.Learn.UnmappedDiscipline"),
    }),
  });
}

/** Register the reroll / "Add Action Point" handlers on the learn roll card. */
export function registerLearnCardContextMenu() {
  registerTrainingReroll(LEARNING);
}
