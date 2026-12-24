/**
 * Every automated change to an actor's chakra goes through here, except that a
 * rest is committed in PF1e's own batch (lifecycle/rest.mjs). The ledger
 * keeps three things in step: the actor's pool, temporary chakra and reserve;
 * what is left of the temporary chakra each buff granted; and the chakra
 * conditions.
 */

import { MODULE_ID } from "../../core/constants.mjs";
import {
  chakraPoolTempPath,
  chakraPoolValuePath,
  chakraReserveValuePath,
} from "../../core/flag-paths.mjs";
import { checkAndUpdateConditions } from "./conditions.mjs";

const grantRemainingPath = `flags.${MODULE_ID}.temporaryChakra.remaining`;

const positive = (value) => Math.max(0, Number(value) || 0);

export function readChakra(actor) {
  const { pool, reserve } = actor?.flags?.[MODULE_ID]?.chakra ?? {};
  return {
    temp: positive(pool?.temp),
    pool: positive(pool?.value),
    reserve: positive(reserve?.value),
  };
}

/** Temporary chakra a buff granted that has not been spent yet. */
export function temporaryChakraGrantRemaining(item) {
  return positive(item?.flags?.[MODULE_ID]?.temporaryChakra?.remaining);
}

export function allocateTemporaryChakraGrantSpend(items, amount) {
  let remaining = positive(amount);
  const updates = [];

  for (const item of items ?? []) {
    if (remaining <= 0) break;
    const grant = temporaryChakraGrantRemaining(item);
    if (grant <= 0) continue;

    const spent = Math.min(remaining, grant);
    updates.push({ _id: item.id, [grantRemainingPath]: grant - spent });
    remaining -= spent;
  }

  return { updates, remaining };
}

/** Write the given values, then the buff grants, then review the conditions. */
async function commit(actor, { temp, pool, reserve }, { grantUpdates = [], extra = {} } = {}) {
  const updates = { ...extra };
  if (temp !== undefined) updates[chakraPoolTempPath] = temp;
  if (pool !== undefined) updates[chakraPoolValuePath] = pool;
  if (reserve !== undefined) updates[chakraReserveValuePath] = reserve;
  await actor.update(updates);

  if (grantUpdates.length && actor.updateEmbeddedDocuments) {
    await actor.updateEmbeddedDocuments("Item", grantUpdates);
  }
  await checkAndUpdateConditions(actor);
}

export function availableChakra(actor) {
  const { temp, pool } = readChakra(actor);
  return temp + pool;
}

export function canPayChakra(actor, amount) {
  return availableChakra(actor) >= positive(amount);
}

/**
 * Split a cost between temporary chakra and pool, in that order. The reserve
 * never pays directly. Emergency Transfer: when a spend empties the pool, the
 * body burns the whole reserve to return 1 chakra to it.
 */
export function calculateChakraSpend(actor, cost, { emergencyTransfer = true } = {}) {
  const amount = positive(cost);
  const chakra = readChakra(actor);
  const fromTemp = Math.min(amount, chakra.temp);
  const fromPool = Math.min(amount - fromTemp, chakra.pool);

  let pool = chakra.pool - fromPool;
  let { reserve } = chakra;
  if (emergencyTransfer && pool <= 0 && reserve > 0) {
    pool = 1;
    reserve = 0;
  }

  const spendParts = [];
  if (fromTemp > 0) spendParts.push(`${fromTemp} temp`);
  if (fromPool > 0) spendParts.push(`${fromPool} pool`);

  return {
    temp: chakra.temp - fromTemp,
    pool,
    reserve,
    fromTemp,
    fromPool,
    summary: spendParts.join(", ") || "0",
  };
}

/**
 * Commit a calculated spend or chakra damage. `extra` joins the same actor
 * update. Returns what `refundChakra` needs to undo it.
 */
export async function applyChakraSpend(actor, spend, { extra = {} } = {}) {
  const { updates } = allocateTemporaryChakraGrantSpend(actor.items, spend.fromTemp);
  const fromGrants = updates.map((update) => ({
    id: update._id,
    amount: temporaryChakraGrantRemaining(actor.items.get(update._id)) - update[grantRemainingPath],
  }));
  const { temp, pool } = spend;
  const reserve = spend.reserve === readChakra(actor).reserve ? undefined : spend.reserve;
  await commit(actor, { temp, pool, reserve }, { grantUpdates: updates, extra });
  return { fromTemp: spend.fromTemp, fromPool: spend.fromPool, fromGrants };
}

export async function payChakra(actor, amount) {
  if (!canPayChakra(actor, amount)) {
    return { paid: false, spend: null };
  }

  const spend = calculateChakraSpend(actor, amount);
  await applyChakraSpend(actor, spend);
  return { paid: true, spend };
}

/**
 * Undo a spend. Chakra granted by a buff goes back to that buff, or is lost if
 * the buff has ended since.
 */
export async function refundChakra(actor, { fromTemp, fromPool, fromGrants = [] } = {}) {
  let tempRefund = positive(fromTemp);
  const poolRefund = positive(fromPool);
  const grantUpdates = [];
  for (const { id, amount } of fromGrants) {
    const item = actor.items.get(id);
    if (item) {
      const remaining = temporaryChakraGrantRemaining(item) + amount;
      grantUpdates.push({ _id: id, [grantRemainingPath]: remaining });
    } else {
      tempRefund -= amount;
    }
  }
  if (tempRefund <= 0 && poolRefund <= 0) return;

  const { temp, pool } = readChakra(actor);
  await commit(actor, { temp: temp + tempRefund, pool: pool + poolRefund }, { grantUpdates });
}

/** With `buff`, the amount joins that buff's grant, so what is left of it ends with the buff. */
export async function grantTemporaryChakra(actor, amount, { buff } = {}) {
  const granted = positive(amount);
  const grantUpdates = buff
    ? [{ _id: buff.id, [grantRemainingPath]: temporaryChakraGrantRemaining(buff) + granted }]
    : [];
  await commit(actor, { temp: readChakra(actor).temp + granted }, { grantUpdates });
}

/** Take back what is left of a grant when its buff ends. */
export async function revokeTemporaryChakra(actor, amount) {
  await commit(actor, { temp: Math.max(0, readChakra(actor).temp - positive(amount)) });
}

/** Tap Reserves: turn reserve into temporary chakra. */
export async function drawFromReserve(actor, amount) {
  const { temp, reserve } = readChakra(actor);
  await commit(actor, { temp: temp + amount, reserve: Math.max(0, reserve - amount) });
}

/**
 * Rest: item updates that empty every buff's grant, to go with the actor update
 * that clears temporary chakra. lifecycle/rest.mjs commits both.
 */
export function restedGrantUpdates(actor) {
  return allocateTemporaryChakraGrantSpend(actor.items, Infinity).updates;
}
