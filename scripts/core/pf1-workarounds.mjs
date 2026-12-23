import { SKILL_RENAMES, toSkillId } from "../data/skill-ids.mjs";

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

/**
 * Keep criticals that PF1e v11 data leaves out.
 *
 * v11 read a missing threat range as 20. PF1e 12.1 reads it as "cannot crit",
 * and drops the multiplier stored next to it when it saves. Only v11 keeps an
 * item's actions in a list, so filling the range in before PF1e converts that
 * list happens once per item and never overrides a later choice.
 *
 * @param {typeof ActionItemModel} ActionItemModel - `pf1.models.item.abstract.ActionItemModel`
 */
export function keepImplicitCriticals(ActionItemModel) {
  const migrateData = ActionItemModel.migrateData;
  ActionItemModel.migrateData = function (source, ...args) {
    if (Array.isArray(source.actions)) source.actions.forEach(fillThreatRange);
    return migrateData.call(this, source, ...args);
  };
}

/** Actions with an attack roll, the ones that can threaten a critical. */
export const ATTACK_TYPES = new Set(["mwak", "rwak", "twak", "msak", "rsak", "mcman", "rcman"]);

/** Write down, in place, the threat range v11 assumed for an attack that stores none. */
export function fillThreatRange(action) {
  if (!ATTACK_TYPES.has(action?.actionType) || action.ability?.critRange !== undefined) return;
  action.ability = { ...action.ability, critRange: 20 };
}

/** v11's own skill IDs and their v12 names, which a custom skill must not take. */
const PF1_SKILL_IDS = new Set(Object.entries(SKILL_RENAMES).flat());

/**
 * Keep custom skills and subskills that PF1e's migration would drop.
 *
 * v11 accepted any ID for them. PF1e 12.1 reuses it as the new skill item's
 * identifier, refuses one that is not a slug ("Ninja"), and goes on without the
 * skill. Only v11 stores skills on the actor itself, so an actor that has been
 * converted is never touched. `renameSkill` gives the bonuses the same new ID.
 *
 * @param {typeof BaseCharacterModel} CharacterModel - Shared by characters and NPCs.
 */
export function keepCustomSkills(CharacterModel) {
  const migrateData = CharacterModel.migrateData;
  CharacterModel.migrateData = function (source, ...args) {
    if (source.skills) source.skills = withValidIds(source.skills, PF1_SKILL_IDS);
    for (const skill of Object.values(source.skills ?? {})) {
      if (skill?.subSkills) skill.subSkills = withValidIds(skill.subSkills);
    }
    return migrateData.call(this, source, ...args);
  };
}

function withValidIds(skills, reserved = []) {
  const ids = Object.keys(skills);
  const valid = ids.filter((id) => toSkillId(id) === id);
  if (valid.length === ids.length) return skills;
  const taken = new Set([...valid, ...reserved]);
  const rename = (id) => {
    if (valid.includes(id)) return id;
    const slug = toSkillId(id);
    let next = slug;
    for (let n = 2; taken.has(next); n++) next = `${slug}${n}`;
    taken.add(next);
    return next;
  };
  return Object.fromEntries(ids.map((id) => [rename(id), skills[id]]));
}
