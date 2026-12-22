/**
 * Stop PF1e 12.1 from losing its skill cache.
 *
 * Changing the `pf1.skills` setting clears `pf1.utils.packs.skills`, but
 * `generateSkillCache` then returns its old promise without storing the result,
 * so the cache stays null until a reload. PF1e's own world migration changes
 * that setting in worlds with background skills, and every actor then fails to
 * migrate. Keeping the previous cache avoids it; newly added skill packs show
 * up after a reload, as PF1e already recommends. Remove once PF1e resets the
 * promise.
 *
 * @param {object} packs - `pf1.utils.packs`
 */
export function guardSkillCache(packs) {
  let cache = packs.skills;
  Object.defineProperty(packs, "skills", {
    configurable: true,
    enumerable: true,
    get: () => cache,
    set: (value) => {
      if (value) cache = value;
    },
  });
}

/**
 * Take a resting token's own updates out of PF1e's rest batch.
 *
 * PF1e 12.1 addresses them by actor ID, which for an unlinked token is its base
 * actor, so the rest heals the wrong actor. The caller saves the returned data
 * on the token itself. Remove once PF1e rests tokens correctly.
 *
 * @param {ActorPF} actor - The unlinked token's actor.
 * @param {object[]} operations - PF1e's rest operations, changed in place.
 * @returns {object} Merged update data without `_id`; empty if there was none.
 */
export function takeTokenActorUpdates(actor, operations) {
  const taken = {};
  for (const operation of [...operations]) {
    if (operation.documentName !== "Actor" || operation.action !== "update") continue;
    const others = [];
    for (const update of operation.updates) {
      if (update._id !== actor.id) {
        others.push(update);
        continue;
      }
      const data = { ...update };
      delete data._id;
      foundry.utils.mergeObject(taken, data);
    }
    if (others.length) operation.updates = others;
    else operations.splice(operations.indexOf(operation), 1);
  }
  return taken;
}

/**
 * Keep the attack bonus of manually added extra attacks.
 *
 * PF1e 12.1 creates those attacks but drops the formula each one has, so a
 * second attack at -5 rolls at full bonus. Remove once PF1e adds it itself.
 *
 * @param {ActionUse} actionUse - Changed so that its own attacks are complete.
 */
export function restoreManualAttackBonuses(actionUse) {
  const generateAttacks = actionUse.generateAttacks;
  actionUse.generateAttacks = function (...args) {
    const generated = generateAttacks.apply(this, args);
    const manual = this.shared.action.extraAttacks?.manual ?? [];
    for (const attack of this.shared.attacks) {
      const formula = manual[attack.manualIndex]?.formula;
      if (!formula || attack.bonuses.some((bonus) => bonus.formula === formula)) continue;
      attack.bonuses.push({ formula });
      attack._resolveBonuses();
    }
    return generated;
  };
}
