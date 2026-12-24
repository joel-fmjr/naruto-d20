/**
 * What a maintained buff costs each time its upkeep is due. One path for every
 * resource (chakra, HP, Chakra damage) and for buffs with or without a duration;
 * turn-maintenance.mjs decides when it is due and renews or ends the buff.
 */
import { askDialog } from "../../../ui/dialogs.mjs";
import { applyHpCost, commitHpCost, rollHpCost } from "../../../data/hp-cost.mjs";
import { calculateChakraDamage, commitChakraDamage } from "../../chakra/damage.mjs";
import { availableChakra, canPayChakra, payChakra } from "../../chakra/ledger.mjs";
import {
  consumeRankMasteryFreeUse,
  ensureRankMasteryDailyUse,
  hasRankMasteryFreeUseAvailable,
} from "../ranks/buffs.mjs";

/**
 * Ask for (policy "prompt"), waive or charge the upkeep of a buff.
 *
 * @param {ActorPF} actor
 * @param {string} buffId
 * @param {ItemPF} technique - The technique that pays for the buff.
 * @param {object} facets - `maintenanceFacets(technique)`.
 * @returns {Promise<{interval: number}|{ended: "declined"|"unpaid"|"lethal"}>}
 *   Rounds until the next upkeep, or why the buff must end.
 */
export async function settleUpkeep(actor, buffId, technique, facets) {
  const { resource, interval } = facets;
  if (!resource) return { interval };

  const asks = facets.policy !== "forced";
  const mastery = Number(technique.system?.mastery) || 0;
  if (asks && facets.waiver === "step" && mastery >= facets.waiverStep) return { interval };

  const formula = String(facets.cost || "0");
  const rollData = masteryRollData(actor, technique);
  // Chakra is asked for by its amount; the other costs show their formula and roll on a yes.
  const chakraCost = resource === "chakra" ? await rollAmount(formula, rollData) : 0;

  if (asks) {
    const free = facets.waiver === "freeUse" && mastery >= facets.waiverStep;
    const source = free ? await ensureRankMasteryDailyUse(technique) : technique;
    const canUseFree = free && hasRankMasteryFreeUseAvailable(source);
    const choice =
      resource === "chakra"
        ? await promptChakraUpkeep(actor, source, chakraCost, { ...facets, canUseFree })
        : await promptDamageUpkeep(source, formula, { ...facets, canUseFree });
    // The buff can end while the question is open.
    if (choice === "end" || !actor.items.has(buffId)) return { ended: "declined" };
    if (choice === "free") {
      if (await consumeRankMasteryFreeUse(source)) return { interval: facets.freeRounds };
      ui.notifications.warn(
        game.i18n.format("NarutoD20.Notifications.RankMasteryFreeUseUnavailable", {
          name: source.name,
        }),
      );
      return { ended: "unpaid" };
    }
  }

  const ended = await oneAtATime(actor, () =>
    charge(actor, technique, facets, { formula, rollData, chakraCost }),
  );
  return ended ? { ended } : { interval };
}

const charging = new Map();

/**
 * Wait for the actor's other upkeep charges before running this one: two charged
 * together would each start from the same HP or chakra, and one would be lost.
 */
export async function oneAtATime(actor, run) {
  const current = (charging.get(actor.uuid) ?? Promise.resolve()).then(run);
  const settled = current.catch(() => {});
  charging.set(actor.uuid, settled);
  try {
    return await current;
  } finally {
    if (charging.get(actor.uuid) === settled) charging.delete(actor.uuid);
  }
}

/** @returns {Promise<"unpaid"|"lethal"|null>} Why the cost was not charged. */
async function charge(actor, technique, facets, { formula, rollData, chakraCost }) {
  if (facets.resource === "chakra") {
    if (!canPayChakra(actor, chakraCost) || !(await payChakra(actor, chakraCost)).paid) {
      warnInsufficientChakra(actor, technique, chakraCost);
      return "unpaid";
    }
  } else if (facets.resource === "chakraDamage") {
    const amount = await rollAmount(formula, rollData);
    const damage = calculateChakraDamage(actor, amount);
    if (damage.hpOverflow > 0 && currentHp(actor) - damage.hpOverflow < 1) {
      return "lethal";
    }
    await commitChakraDamage(actor, technique, damage, amount);
  } else if (facets.policy !== "forced") {
    // Someone who chooses to pay may drop below 1 HP.
    await applyHpCost(actor, formula, rollData);
  } else {
    const { roll, amount } = await rollHpCost(actor, formula, rollData);
    if (currentHp(actor) - amount < 1) return "lethal";
    await commitHpCost(actor, roll, amount);
  }
  return null;
}

/** Roll data for upkeep and healing formulas, with the technique's `@mastery`. */
export function masteryRollData(actor, technique) {
  return {
    ...(actor.getRollData?.() ?? {}),
    mastery: Number(technique.system?.mastery) || 0,
  };
}

/** Roll a formula to a whole amount, never negative. */
export async function rollAmount(formula, rollData) {
  const roll = await RollPF.safeRoll(String(formula), rollData);
  return Math.max(0, Math.floor(Number(roll?.total) || 0));
}

const currentHp = (actor) => Number(actor.system?.attributes?.hp?.value) || 0;

function warnInsufficientChakra(actor, technique, cost) {
  ui.notifications.warn(
    game.i18n.format("NarutoD20.Notifications.RankBuffMaintenanceNotEnoughChakra", {
      actor: actor.name,
      name: technique.name,
      cost,
      available: availableChakra(actor),
    }),
  );
}

function promptChakraUpkeep(actor, technique, cost, { interval, canUseFree, freeRounds }) {
  const { escapeHTML } = foundry.utils;
  const { name } = technique;
  return promptUpkeep({
    title: game.i18n.format("NarutoD20.RankBuffMaintenance.Title", { name }),
    message: game.i18n.format("NarutoD20.RankBuffMaintenance.Message", {
      actor: escapeHTML(actor.name),
      name: escapeHTML(name),
      cost,
      interval,
    }),
    freeRounds: canUseFree ? freeRounds : 0,
    pay: {
      id: "maintain",
      icon: "fa-fire",
      label: game.i18n.localize("NarutoD20.RankBuffMaintenance.Maintain"),
    },
    end: {
      id: "deactivate",
      label: game.i18n.localize("NarutoD20.RankBuffMaintenance.Deactivate"),
    },
  });
}

function promptDamageUpkeep(technique, formula, { resource, canUseFree, freeRounds }) {
  const { escapeHTML } = foundry.utils;
  const { name } = technique;
  const suffix = resource === "chakraDamage" ? "ChakraDamage" : "";
  const payKey = suffix ? "TakeChakraDamage" : "PayHp";
  return promptUpkeep({
    title: game.i18n.format("NarutoD20.Maintenance.UpkeepTitle", { name }),
    message: game.i18n.format(`NarutoD20.Maintenance.UpkeepMessage${suffix}`, {
      name: escapeHTML(name),
      formula: escapeHTML(formula),
    }),
    freeRounds: canUseFree ? freeRounds : 0,
    pay: {
      id: "pay",
      icon: "fa-heart-broken",
      label: game.i18n.format(`NarutoD20.Maintenance.${payKey}`, { formula }),
    },
    end: { id: "break", label: game.i18n.localize("NarutoD20.Maintenance.Break") },
  });
}

/** Resolves to "pay", "free" or "end"; closing the dialog ends the buff. */
function promptUpkeep({ title, message, freeRounds, pay, end }) {
  const buttons = [
    {
      action: pay.id,
      icon: `fas ${pay.icon}`,
      label: pay.label,
      default: !freeRounds,
      value: "pay",
    },
    { action: end.id, icon: "fas fa-times", label: end.label, value: "end" },
  ];
  let content = `<p>${message}</p>`;
  if (freeRounds) {
    buttons.unshift({
      action: "free",
      icon: "fas fa-certificate",
      label: game.i18n.localize("NarutoD20.RankMasteryFreeUse.UseFree"),
      default: true,
      value: "free",
    });
    content += `<p>${game.i18n.format("NarutoD20.RankMasteryFreeUse.MaintenanceMessage", {
      rounds: freeRounds,
    })}</p>`;
  }
  return askDialog({ title, content, buttons, dismissed: "end" });
}
