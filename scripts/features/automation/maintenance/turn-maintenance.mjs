import { MODULE_ID } from "../../../core/constants.mjs";
import {
  getMaintenanceBuffFlag,
  maintenanceBuffDuration,
  maintenanceFacets,
  maintenanceRoundsRemaining,
  shouldChargeUpkeep,
} from "./buffs.mjs";
import { masteryRollData, oneAtATime, rollAmount, settleUpkeep } from "./upkeep.mjs";
import { applyModeBuff, promptModeChoice } from "../buffs/application.mjs";
import { revokeTemporaryChakra, temporaryChakraGrantRemaining } from "../../chakra/ledger.mjs";
import { applyConditionBenefits } from "../buffs/condition-benefits.mjs";

const GATE_DISCIPLINE = "Hachimon Tonkou";
const pending = new Set();

export function registerTurnMaintenance() {
  Hooks.on("updateItem", (item, changed, options, userId) => {
    if (userId !== game.user.id) return;
    if (options?.pf1?.reason !== "duration") return;
    if (changed?.system?.active !== false) return;
    if (item.type !== "buff") return;
    if (!item.flags?.[MODULE_ID]?.sourceId) return;

    const mFlag = item.flags?.[MODULE_ID]?.maintenanceBuff;
    if (mFlag?.model === "duration") {
      const tdActor = item.actor;
      if (!tdActor?.isOwner) return;
      const itemId = item.id;
      window.setTimeout(() => endUpkeep(tdActor, itemId, "expired"), 0);
      return;
    }

    const actor = item.actor;
    if (!actor?.isOwner) return;

    if (queueMaintenance(item)) return;

    // No maintenance descriptor → delete the spent buff (deferred past the
    // expiry transaction, then re-checked).
    const itemId = item.id;
    window.setTimeout(() => deleteMaintenanceBuff(actor, itemId), 0);
  });

  Hooks.on("updateCombat", (combat, changed) => {
    if (changed?.turn === undefined && changed?.round === undefined) return;
    const actor = combat.combatant?.actor;
    if (!actor) return;
    if (!actor.activeOwner?.isSelf) return;
    runTurnUpkeep(actor, combat);
  });

  Hooks.on("deleteItem", (item, options, userId) => {
    if (userId !== game.user.id) return;
    if (item.type !== "buff") return;
    const actor = item.actor;
    if (!actor?.isOwner) return;
    const flag = getMaintenanceBuffFlag(item);
    const shouldClearHealing =
      flag?.sourceTechniqueId && flag.hasHeal && !!actor.system?.traits?.fastHealing;
    const remainingTemp = temporaryChakraGrantRemaining(item);
    if (!shouldClearHealing && remainingTemp <= 0) return;
    window.setTimeout(async () => {
      try {
        if (shouldClearHealing) await actor.update({ "system.traits.fastHealing": "" });
        if (remainingTemp > 0) await revokeTemporaryChakra(actor, remainingTemp);
      } catch (err) {
        console.error(`naruto-d20 | failed to undo the ended buff on "${actor.name}":`, err);
      }
    }, 0);
  });
}

function runTurnUpkeep(actor, combat) {
  const currentRound = Number(combat.round) || 0;
  for (const item of actor.items) {
    if (item.type !== "buff" || !item.system?.active) continue;
    const flag = getMaintenanceBuffFlag(item);
    if (!flag?.sourceTechniqueId) continue;

    if (flag.model === "toggle" && (flag.startRound ?? null) === null) {
      // Activated out of combat (no game.combat at apply time) → anchor on the
      // current round so upkeep begins next turn, without charging this turn.
      queueDeferred(item, () =>
        actor.items
          .get(item.id)
          ?.update({ [`flags.${MODULE_ID}.maintenanceBuff.startRound`]: currentRound }),
      );
    } else if (isUpkeepDue(flag, currentRound)) {
      queueDeferred(item, () => runUpkeep(actor, item.id, currentRound));
    }
  }
}

function isUpkeepDue(flag, currentRound) {
  const { model, startRound, interval } = flag;
  if (model === "toggle") {
    const elapsed = currentRound - startRound;
    return elapsed > 0 && elapsed % Math.max(1, Number(interval) || 1) === 0;
  }
  if (model !== "duration") return false;
  return shouldChargeUpkeep({
    remaining: maintenanceRoundsRemaining({ ...flag, currentRound }),
    currentRound,
    startRound,
    interval,
    lastUpkeepRound: flag.lastUpkeepRound,
  });
}

/** Charge a buff whose upkeep is due, then apply its turn benefits and renew or end it. */
async function runUpkeep(actor, itemId, currentRound) {
  const item = actor.items.get(itemId);
  if (!item) return;
  const flag = getMaintenanceBuffFlag(item);
  // Buffs from before upkeep models existed get here by expiring, so they are inactive.
  if (Boolean(flag?.model) !== Boolean(item.system?.active)) return;

  const technique = flag?.sourceTechniqueId ? actor.items.get(flag.sourceTechniqueId) : null;
  const facets = maintenanceFacets(technique);
  if (!facets) return deleteMaintenanceBuff(actor, itemId);

  // A buff without a duration gives nothing until its upkeep is settled.
  if (flag.model === "toggle") await item.update({ "system.active": false });

  const { ended, interval } = await settleUpkeep(actor, itemId, technique, facets);
  if (ended) return endUpkeep(actor, itemId, ended);
  await oneAtATime(actor, () => applyTurnBenefits(actor, technique, facets));

  if (facets.choice === "mode") {
    const mode = await promptModeChoice(technique, { current: flag.modeId, allowBreak: true });
    if (!actor.items.has(itemId)) return;
    if (!mode || mode === "break") return endUpkeep(actor, itemId, "declined");
    // The chosen mode's buff starts now, with the rounds that are left.
    const rounds = maintenanceRoundsRemaining({ ...flag, currentRound });
    const duration = flag.model === "duration" ? { units: "round", value: rounds } : null;
    return applyModeBuff(technique, actor, { modeId: mode, interval, duration });
  }

  if (flag.model === "duration") {
    await actor.items.get(itemId)?.update({
      [`flags.${MODULE_ID}.maintenanceBuff.lastUpkeepRound`]: currentRound,
      [`flags.${MODULE_ID}.maintenanceBuff.startRound`]: flag.startRound ?? currentRound,
    });
    return;
  }
  await refreshMaintenanceBuff(actor, itemId, interval);
}

/** @param {"expired"|"lethal"|"unpaid"|"declined"} reason */
async function endUpkeep(actor, itemId, reason) {
  const item = actor.items.get(itemId);
  if (!item) return;
  const technique = actor.items.get(getMaintenanceBuffFlag(item)?.sourceTechniqueId);

  if (technique?.system?.discipline === GATE_DISCIPLINE) {
    try {
      await actor.setConditions({ fatigued: true });
    } catch (err) {
      console.error(`naruto-d20 | failed to set fatigued on "${actor.name}":`, err);
    }
  }

  await deleteMaintenanceBuff(actor, itemId);

  // An unpaid cost has its own warning, and a declined one needs none.
  const message = { expired: "UpkeepExpired", lethal: "UpkeepEnded" }[reason];
  if (!message) return;
  ui.notifications.info(
    game.i18n.format(`NarutoD20.Maintenance.${message}`, { name: technique?.name ?? item.name }),
  );
}

function queueMaintenance(item) {
  const flag = getMaintenanceBuffFlag(item);
  if (!flag?.sourceTechniqueId) return false;
  // bonus/temp rank grants don't pay maintenance — let the generic delete handle them.
  if (flag?.key && (flag.grantType ?? "paid") !== "paid") return false;
  const actor = item.actor;
  const technique = actor.items.get(flag.sourceTechniqueId);
  if (!technique || !maintenanceFacets(technique)) {
    // Source gone or no longer maintained → fall through to generic delete.
    return false;
  }
  return queueDeferred(item, () => runUpkeep(actor, item.id, Number(game.combat?.round) || 0));
}

/** Run after the current update, once per buff at a time. */
function queueDeferred(item, run) {
  const key = `${item.actor.uuid}:${item.id}`;
  if (pending.has(key)) return true;
  pending.add(key);
  window.setTimeout(async () => {
    try {
      await run();
    } catch (err) {
      console.error(`naruto-d20 | upkeep of "${item.name}" failed:`, err);
    } finally {
      pending.delete(key);
    }
  }, 0);
  return true;
}

async function applyTurnBenefits(actor, technique, facets) {
  if (facets.heal) {
    const amount = await rollAmount(facets.heal, masteryRollData(actor, technique));
    const hp = actor.system?.attributes?.hp ?? {};
    const cur = Number(hp.value ?? 0) || 0;
    const max = Number(hp.max ?? cur) || cur;
    const healed = Math.min(amount, Math.max(0, max - cur));

    // Always stamp fastHealing each turn so the defenses card stays current; the teardown hook clears it.
    const updates = { "system.traits.fastHealing": String(amount) };
    if (healed > 0) updates["system.attributes.hp.value"] = cur + healed;
    await actor.update(updates);

    if (healed > 0) {
      await ChatMessage.implementation.create({
        speaker: ChatMessage.implementation.getSpeaker({ actor }),
        content: `<p>${game.i18n.format("NarutoD20.Maintenance.FastHealingFlavor", {
          name: technique.name,
          amount,
          hp: healed,
        })}</p>`,
      });
    }
  }

  await applyConditionBenefits(actor, facets);
}

export async function refreshMaintenanceBuff(actor, itemId, interval) {
  const current = actor.items.get(itemId);
  if (!current) return;
  const flag = getMaintenanceBuffFlag(current);
  if (flag?.model === "toggle") {
    await current.update({
      "system.active": true,
      "system.duration.units": "perm",
      "system.duration.value": "",
      [`flags.${MODULE_ID}.maintenanceBuff.startRound`]: game.combat?.round ?? null,
      // Free rounds can outlast the paid interval, and the next paid renewal restores it.
      [`flags.${MODULE_ID}.maintenanceBuff.interval`]: Math.max(1, Number(interval) || 1),
    });
    return;
  }
  const d = maintenanceBuffDuration(interval);
  await current.update({
    "system.active": true,
    "system.duration.units": d.units,
    "system.duration.value": d.value,
    "system.duration.end": d.end,
    "system.duration.start": d.start,
  });
}

async function deleteMaintenanceBuff(actor, itemId) {
  if (!actor.items.has(itemId)) return;
  try {
    await actor.deleteEmbeddedDocuments("Item", [itemId]);
  } catch (err) {
    if (actor.items.has(itemId)) {
      console.error(`naruto-d20 | failed to delete maintenance buff "${itemId}":`, err);
    }
  }
}
