import { MODULE_ID } from "../../../core/constants.mjs";
import { grantTemporaryChakra, temporaryChakraGrantRemaining } from "../../chakra/ledger.mjs";
import { resolveRankTechnique } from "../ranks/buffs.mjs";
import {
  MAINTENANCE_BUFF_FLAG,
  MAINTENANCE_BUFF_FLAG_PATH,
  MAINTENANCE_MODES,
  STANCE_SOURCE_TECHNIQUE_ID_FLAG,
  STANCE_SOURCE_TECHNIQUE_ID_FLAG_PATH,
  allowsStanceStacking,
  durationInRounds,
  findConflictingStanceBuffs,
  findMaintenanceBuffForTechnique,
  isStanceTechnique,
  maintenanceBuffFlagData,
  maintenanceFacets,
  maintenanceModeBuffName,
  maintenanceModeById,
  realMaintenanceBuffDuration,
  resolveMaintenanceModel,
  toggleMaintenanceBuffDuration,
} from "../maintenance/buffs.mjs";
import { startUpkeepClock } from "../maintenance/upkeep-clock.mjs";
import { applyConditionBenefits } from "./condition-benefits.mjs";
import { characterLevel } from "../../actor-stats/character-level.mjs";

const SOURCE_FLAG = MODULE_ID;
const DEFAULT_BUFF_PACK_ID = "naruto-d20.technique-buffs";
const buffIndexCache = new Map();

export function extractTemporaryChakraGrant(changes = []) {
  return changes.reduce((total, change) => {
    if (change?.target !== "temporaryChakra") return total;
    if ((change.operator ?? "add") !== "add") return total;
    const amount = Math.max(0, Number(change.formula ?? change.value ?? 0) || 0);
    return total + amount;
  }, 0);
}

/**
 * Entry point: orchestrate buff lookup → target resolution → application.
 * Called from performTechnique after a successful perform check.
 * `action` is the ItemAction that was used — its duration is copied onto the buff.
 * `freeUse` marks a rank activated with its daily mastery free rounds.
 */
export async function applyTechniqueBuff(item, actor, action, { freeUse = false } = {}) {
  const auto = item.system.automation;
  if (!auto?.enabled) return;

  if (game.settings.get(MODULE_ID, "buffTargetFiltering") === "off") return;

  const facets = maintenanceFacets(item);
  // A rank's buff has another name and a level: resolveTechniqueBuffContext handles it.
  if (facets && !resolveRankTechnique(item.name)) {
    if (facets.choice === "mode") {
      await applyModeBuff(item, actor, {
        interval: facets.interval,
        duration: resolveBuffDurationFromAction(action),
      });
      return;
    }
    const onPerformer =
      facets.resource === "hp" || facets.resource === "chakraDamage" || auto.maintenance.element;
    const hasUpkeep =
      facets.resource || facets.heal || facets.tempChakra || facets.clearConditions.length;
    if (onPerformer || hasUpkeep) {
      if (onPerformer || targetsPerformer(item)) {
        const duration = resolveBuffDurationFromAction(action);
        await applyUpkeepBuff(item, actor, facets.interval, duration);
        return;
      }
      // Upkeep runs on the performer's own buff, so one on other targets is not charged.
      ui.notifications.warn(
        game.i18n.format("NarutoD20.Maintenance.UpkeepOnTargets", { name: item.name }),
      );
    }
  }

  const context = resolveTechniqueBuffContext(item, { freeUse });
  const buffEntry = await resolveBuffMatch(context.buffName);
  if (!buffEntry) {
    console.warn(
      `naruto-d20 | No buff found named "${context.buffName}" in technique-buffs compendia.`,
    );
    return;
  }

  const buffDoc = await resolveBuffDocument(buffEntry);
  if (!buffDoc) return;

  const applyTargets = resolveBuffTargets(item, actor, context);
  if (!applyTargets.length) return;

  const duration = context.duration ?? resolveBuffDurationFromAction(action);

  for (const targetActor of applyTargets) {
    await removeConflictingExclusiveStances(targetActor, item);
    await applyBuffToTarget(buffDoc, targetActor, {
      duration,
      level: context.level,
      maintenanceBuff: context.maintenanceBuff,
      stanceSourceTechniqueId: isStanceTechnique(item) ? item.id : null,
    });
  }
}

export function clearBuffLookupCache() {
  buffIndexCache.clear();
}

/**
 * Apply (or switch) a mode-choice maintenance buff on the performer. Each mode maps to
 * a "<technique> (Dexterity|Strength)" buff variant. Switching deletes the previous
 * mode's buff so only one maintenance buff is ever active for the technique. Nothing is
 * charged here.
 */
export async function applyModeBuff(
  item,
  actor,
  { modeId = null, interval = 1, duration = null } = {},
) {
  if (!actor?.isOwner) return;

  const resolvedModeId = modeId ?? (await promptModeChoice(item, { initial: true }));
  // Closing the first question changes nothing: the technique and any active mode stay.
  const mode = maintenanceModeById(resolvedModeId);
  if (!mode) return;

  const buffEntry = await resolveBuffMatch(maintenanceModeBuffName(item, mode));
  if (!buffEntry) {
    console.warn(
      `naruto-d20 | No mode buff found named "${maintenanceModeBuffName(item, mode)}" in technique-buffs compendia.`,
    );
    return;
  }

  const buffDoc = await resolveBuffDocument(buffEntry);
  if (!buffDoc) return;

  const tracking = await upkeepTracking(item, actor, { interval, duration, modeId: mode.id });
  await removeConflictingExclusiveStances(actor, item);

  // Drop any previously applied mode buff for this technique before applying the new one.
  const existing = findMaintenanceBuffForTechnique(actor, item.id);
  if (existing && existing.flags?.[SOURCE_FLAG]?.sourceId !== buffDoc.uuid) {
    await removeMaintenanceBuff(actor, existing.id);
  }

  await applyBuffToTarget(buffDoc, actor, tracking);
  await applyConditionBenefits(actor, maintenanceFacets(item));
}

/**
 * Apply (or refresh) a technique's upkeep buff on the performer, looked up by the
 * technique's exact name. Entry was already paid by the perform; the following
 * turns are charged by maintenance/turn-maintenance.mjs.
 */
export async function applyUpkeepBuff(item, actor, interval = 1, duration = null) {
  if (!actor?.isOwner) return;

  const buffEntry = await resolveBuffMatch(item.name);
  if (!buffEntry) {
    console.warn(
      `naruto-d20 | No upkeep maintenance buff found named "${item.name}" in technique-buffs compendia.`,
    );
    return;
  }

  const buffDoc = await resolveBuffDocument(buffEntry);
  if (!buffDoc) return;

  const tracking = await upkeepTracking(item, actor, { interval, duration });
  await removeConflictingExclusiveStances(actor, item);
  await applyBuffToTarget(buffDoc, actor, tracking);
  await applyConditionBenefits(actor, maintenanceFacets(item));
}

/**
 * Buff options that make turn-maintenance.mjs charge the buff. The buff also carries
 * the chosen mode and damage elements, so later turns can read them back.
 */
async function upkeepTracking(item, actor, { interval, duration, modeId }) {
  const { getActiveElements } = await import("../maintenance/element-damage.mjs");
  const facets = maintenanceFacets(item);
  const rounds = durationInRounds(duration);
  const model = resolveMaintenanceModel(facets, rounds);
  const totalRounds = model === "duration" ? Number(rounds.value) : undefined;
  return {
    duration: totalRounds
      ? realMaintenanceBuffDuration({ totalRounds, worldTime: game.time.worldTime })
      : toggleMaintenanceBuffDuration(),
    maintenanceBuff: maintenanceBuffFlagData({
      sourceTechniqueId: item.id,
      modeId,
      elements: getActiveElements(actor, item) ?? [],
      hasHeal: !!facets?.heal,
      model,
      totalRounds,
      ...startUpkeepClock(),
      interval,
    }),
    stanceSourceTechniqueId: isStanceTechnique(item) ? item.id : null,
  };
}

async function removeConflictingExclusiveStances(actor, technique) {
  if (!actor?.isOwner || !isStanceTechnique(technique) || allowsStanceStacking(technique)) return;
  const ids = findConflictingStanceBuffs(actor, technique)
    .map((item) => item.id)
    .filter(Boolean);
  if (!ids.length) return;
  await actor.deleteEmbeddedDocuments("Item", ids);
}

async function removeMaintenanceBuff(actor, itemId) {
  if (!actor.items.has(itemId)) return;
  try {
    await actor.deleteEmbeddedDocuments("Item", [itemId]);
  } catch (err) {
    if (actor.items.has(itemId)) {
      console.error(`naruto-d20 | failed to delete maintenance buff "${itemId}":`, err);
    }
  }
}

/**
 * Prompt the user to pick a maintenance mode (or break the stance). Reused for the initial
 * activation and the per-turn maintenance prompt.
 * Resolves to a mode id ("dex" / "str"), "break", or null (canceled initial activation).
 */
export function promptModeChoice(
  item,
  { current = null, allowBreak = false, initial = false } = {},
) {
  return new Promise((resolve) => {
    let resolved = false;
    const done = (value) => {
      if (resolved) return;
      resolved = true;
      resolve(value);
    };

    const buttons = {};
    for (const mode of MAINTENANCE_MODES) {
      buttons[mode.id] = {
        label: game.i18n.localize(mode.labelKey),
        callback: () => done(mode.id),
      };
    }
    if (allowBreak) {
      buttons.break = {
        icon: '<i class="fas fa-times"></i>',
        label: game.i18n.localize("NarutoD20.Maintenance.Break"),
        callback: () => done("break"),
      };
    }

    const messageKey = initial
      ? "NarutoD20.Maintenance.MessageInitial"
      : "NarutoD20.Maintenance.Message";

    new Dialog({
      title: game.i18n.format("NarutoD20.Maintenance.Title", { name: item.name }),
      content: `<p>${game.i18n.format(messageKey, { name: item.name })}</p>
        <ul>
          <li>${game.i18n.localize("NarutoD20.Maintenance.DexHint")}</li>
          <li>${game.i18n.localize("NarutoD20.Maintenance.StrHint")}</li>
        </ul>`,
      buttons,
      default: maintenanceModeById(current)?.id ?? MAINTENANCE_MODES[0].id,
      // Closing the initial prompt cancels; closing maintenance breaks the stance.
      close: () => done(initial ? null : allowBreak ? "break" : null),
    }).render(true);
  });
}

/**
 * Personal techniques always affect their performer. Other technique buffs
 * require an explicit canvas target so debuffs are not accidentally self-applied.
 */
export function resolveTechniqueBuffContext(item, { freeUse = false } = {}) {
  const rank = resolveRankTechnique(item.name);
  if (rank) {
    const facets = maintenanceFacets(item);
    return {
      ...rank,
      sourceTechniqueId: item.id,
      duration: toggleMaintenanceBuffDuration(),
      maintenanceBuff: {
        // Without upkeep the rank stays until it is turned off, even if it had one before.
        model: null,
        ...maintenanceBuffFlagData({
          sourceTechniqueId: item.id,
          grantType: "paid",
          key: rank.key,
          ...(facets && {
            model: "toggle",
            ...startUpkeepClock(),
            interval: freeUse ? facets.freeRounds : facets.interval,
          }),
        }),
      },
    };
  }

  return {
    buffName: item.name,
    level: null,
    duration: null,
    maintenanceBuff: null,
    selfTarget: false,
  };
}

function resolveBuffTargets(item, actor, context = null) {
  if (context?.selfTarget) return [actor];

  return targetsPerformer(item) ? [actor] : selectedTargetActors();
}

function targetsPerformer(item) {
  const targetMode = item.system?.automation?.targetMode ?? "auto";
  if (targetMode === "auto") return isSelfTargetingTechnique(item);
  return targetMode === "self";
}

function selectedTargetActors() {
  const targets = [...(game.user.targets ?? [])].map((t) => t.actor).filter(Boolean);
  if (targets.length) return targets;

  ui.notifications.warn(game.i18n.localize("NarutoD20.Automation.NoTargets"));
  return [];
}

function isSelfTargetingTechnique(item) {
  const system = item.system ?? {};
  const range = String(system.range ?? "")
    .trim()
    .toLowerCase();
  const target = String(system.target ?? "")
    .trim()
    .toLowerCase();
  const subtype = String(system.subtype ?? "")
    .trim()
    .toLowerCase();

  if (range.startsWith("personal")) return true;
  if (target === "you" || target.startsWith("you ")) return true;

  return subtype.split(/\s*,\s*/).includes("stance") && target === "";
}

/**
 * Extract duration from the ItemAction that triggered this buff.
 * Returns null to leave the buff's own duration untouched (inst / perm / seeText / missing).
 */
function resolveBuffDurationFromAction(action) {
  // ItemAction exposes duration as a direct property; raw data is the fallback
  const dur = action?.duration ?? action?.data?.duration;
  if (!dur?.units || dur.units === "inst" || dur.units === "perm" || dur.units === "seeText") {
    return null;
  }

  const raw = dur.value;
  let value = "";
  if (raw != null && String(raw).trim() !== "") {
    const actor = action?.item?.actor;
    const rollData = action?.getRollData?.() ?? actor?.getRollData?.() ?? {};
    // Techniques have no caster level — make "cl" resolve to character level.
    if (!Number.isFinite(rollData.cl)) {
      rollData.cl = characterLevel(actor);
    }
    const total = RollPF.safeRollSync(String(raw), rollData)?.total;
    value = Number.isFinite(total) ? total : 0;
  }

  return {
    units: String(dur.units),
    value: String(value),
  };
}

/**
 * Search naruto-d20.technique-buffs (and custom compendia) for a buff by name.
 * Optionally searches world items (game.items) of type "buff" — compendia take priority.
 * Returns { exact: [...], variants: [...] } where variants match "Name (X)" pattern.
 */
export async function findBuffByName(name) {
  const { exact, variants } = await findCompendiumBuffMatches(name);
  if (game.settings.get(MODULE_ID, "includeWorldBuffs")) {
    const worldMatches = findWorldBuffMatches(name);
    exact.push(...worldMatches.exact);
    variants.push(...worldMatches.variants);
  }

  return { exact, variants };
}

async function resolveBuffMatch(name) {
  const matches = await findBuffByName(name);
  return selectBuffMatch(matches);
}

function selectBuffMatch({ exact, variants }) {
  return (
    exact.find(isCompendiumBuffEntry) ??
    variants.find(isCompendiumBuffEntry) ??
    exact[0] ??
    variants[0] ??
    null
  );
}

function isCompendiumBuffEntry(entry) {
  return entry?.packId !== null;
}

async function resolveBuffDocument(entry) {
  if (entry.packId === null) {
    return entry.worldItem ?? game.items.get(entry._id);
  }

  const pack = game.packs.get(entry.packId);
  if (!pack) return null;
  return pack.getDocument(entry._id);
}

async function findCompendiumBuffMatches(name) {
  const exact = [];
  const variants = [];
  const variantPrefix = `${name} (`;

  for (const packId of getBuffPackIds()) {
    const pack = game.packs.get(packId);
    if (!pack) continue;
    const index = await getCachedPackIndex(packId, pack);
    collectBuffMatchesFromIndex(index, { name, variantPrefix, packId, exact, variants });
  }

  return { exact, variants };
}

function getBuffPackIds() {
  const packIds = [DEFAULT_BUFF_PACK_ID];
  const custom = game.settings.get(MODULE_ID, "customBuffCompendia");
  if (custom) {
    for (const id of custom
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)) {
      packIds.push(id);
    }
  }
  return packIds;
}

async function getCachedPackIndex(packId, pack) {
  if (buffIndexCache.has(packId)) return buffIndexCache.get(packId);

  const index = await pack.getIndex();
  buffIndexCache.set(packId, index);
  return index;
}

function collectBuffMatchesFromIndex(index, { name, variantPrefix, packId, exact, variants }) {
  for (const entry of index) {
    if (entry.name === name) {
      exact.push({ ...entry, packId });
    } else if (entry.name.startsWith(variantPrefix)) {
      variants.push({ ...entry, packId });
    }
  }
}

function findWorldBuffMatches(name) {
  const exact = [];
  const variants = [];
  const variantPrefix = `${name} (`;

  for (const item of game.items.filter((i) => i.type === "buff")) {
    if (item.name === name) {
      exact.push({ name: item.name, _id: item.id, packId: null, worldItem: item });
    } else if (item.name.startsWith(variantPrefix)) {
      variants.push({ name: item.name, _id: item.id, packId: null, worldItem: item });
    }
  }

  return { exact, variants };
}

/**
 * Apply buff to a single target actor: refresh existing or create from compendium.
 * Tracks origin via flags["naruto-d20"].sourceId so update-vs-create works correctly.
 * If duration is provided it overrides whatever the compendium buff had stored.
 */
export async function applyBuffToTarget(buffDoc, targetActor, options = null) {
  if (!targetActor.isOwner) {
    ui.notifications.warn(
      game.i18n.format("NarutoD20.Automation.NoPermission", { name: targetActor.name }),
    );
    return;
  }

  const { duration, level, maintenanceBuff, stanceSourceTechniqueId } =
    normalizeBuffApplyOptions(options);
  const sourceId = buffDoc.uuid;
  const existing = findExistingAppliedBuff(targetActor, sourceId);

  if (existing) {
    await refreshExistingBuff(buffDoc, existing, {
      duration,
      level,
      maintenanceBuff,
      stanceSourceTechniqueId,
    });
  } else {
    await createBuffOnTarget(buffDoc, targetActor, sourceId, {
      duration,
      level,
      maintenanceBuff,
      stanceSourceTechniqueId,
    });
  }
}

function normalizeBuffApplyOptions(options) {
  if (
    !options ||
    (!("duration" in Object(options)) &&
      !("level" in Object(options)) &&
      !("maintenanceBuff" in Object(options)) &&
      !("stanceSourceTechniqueId" in Object(options)))
  ) {
    return {
      duration: options ?? null,
      level: null,
      maintenanceBuff: null,
      stanceSourceTechniqueId: null,
    };
  }
  return {
    duration: options.duration ?? null,
    level: Number.isInteger(options.level) ? options.level : null,
    maintenanceBuff: options.maintenanceBuff ?? null,
    stanceSourceTechniqueId: options.stanceSourceTechniqueId ?? null,
  };
}

function findExistingAppliedBuff(targetActor, sourceId) {
  return targetActor.items.find((i) => i.flags?.[SOURCE_FLAG]?.sourceId === sourceId);
}

async function refreshExistingBuff(
  buffDoc,
  existing,
  { duration, level, maintenanceBuff, stanceSourceTechniqueId },
) {
  const updates = { "system.active": true };
  if (duration) {
    updates["system.duration.units"] = duration.units;
    updates["system.duration.value"] = duration.value;
    if (duration.end) updates["system.duration.end"] = duration.end;
    if (duration.start !== undefined) updates["system.duration.start"] = duration.start;
  }
  if (level != null) {
    updates["system.level"] = level;
  }
  if (maintenanceBuff) {
    updates[MAINTENANCE_BUFF_FLAG_PATH] = maintenanceBuff;
  }
  if (stanceSourceTechniqueId) {
    updates[STANCE_SOURCE_TECHNIQUE_ID_FLAG_PATH] = stanceSourceTechniqueId;
  }
  // Each use grants the temporary chakra again, on top of what is left of it.
  const grant = extractTemporaryChakraGrant(buffDoc.toObject().system?.changes);
  if (grant > 0) {
    updates[`flags.${SOURCE_FLAG}.temporaryChakra.remaining`] =
      temporaryChakraGrantRemaining(existing) + grant;
  }
  await existing.update(updates);
  if (grant > 0) await grantTemporaryChakra(existing.actor, grant);
}

async function createBuffOnTarget(
  buffDoc,
  targetActor,
  sourceId,
  { duration, level, maintenanceBuff, stanceSourceTechniqueId },
) {
  const itemData = buffDoc.toObject();
  delete itemData._id;
  const temporaryChakraGrant = extractTemporaryChakraGrant(itemData.system?.changes ?? []);

  itemData.flags ??= {};
  itemData.flags[SOURCE_FLAG] ??= {};
  itemData.flags[SOURCE_FLAG].sourceId = sourceId;
  if (maintenanceBuff) itemData.flags[SOURCE_FLAG][MAINTENANCE_BUFF_FLAG] = maintenanceBuff;
  if (stanceSourceTechniqueId) {
    itemData.flags[SOURCE_FLAG][STANCE_SOURCE_TECHNIQUE_ID_FLAG] = stanceSourceTechniqueId;
  }
  if (temporaryChakraGrant > 0) {
    itemData.flags[SOURCE_FLAG].temporaryChakra = { remaining: temporaryChakraGrant };
  }

  itemData.system ??= {};
  if (duration) {
    itemData.system.duration ??= {};
    itemData.system.duration.units = duration.units;
    itemData.system.duration.value = duration.value;
    if (duration.end) itemData.system.duration.end = duration.end;
    if (duration.start !== undefined) itemData.system.duration.start = duration.start;
  }
  if (level != null) {
    itemData.system.level = level;
  }
  itemData.system.active = true;

  await targetActor.createEmbeddedDocuments("Item", [itemData]);

  if (temporaryChakraGrant > 0) {
    await grantTemporaryChakra(targetActor, temporaryChakraGrant);
  }
}
