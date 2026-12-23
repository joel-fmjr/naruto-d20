import { renameSkill } from "../data/skill-ids.mjs";

const LEGACY_ATHLETICS = "ath";
const ATHLETICS = "athletics";

/**
 * Plan how one actor's skill items change after PF1e turned its old skills into
 * items. PF1e marks skills it does not know as custom and may name them by
 * their raw ID. Everything else on the item came from the user and is kept.
 * Pure and safe to repeat.
 *
 * @param {object[]} skillItems - The actor's skill item data.
 * @param {object[]} packSkills - Item data from this module's skill compendium.
 * @param {object} options
 * @param {boolean} options.hasChakra - Whether to add missing skills.
 * @param {Set<string>} [options.inherited] - For an unlinked token, the IDs of
 *   items it inherits from its base actor. The token's own skill wins over them.
 * @returns {{ create: object[], update: object[], delete: string[] }}
 */
export function planSkillMigration(skillItems, packSkills, { hasChakra, inherited = new Set() }) {
  const plan = { create: [], update: [], delete: [] };
  // Subskills are identified by "grouping.identifier", so they never match.
  const topLevel = skillItems.filter((item) => !item.system.grouping);

  for (const native of packSkills) {
    const { identifier: id } = native.system;
    const legacyId = id === ATHLETICS ? LEGACY_ATHLETICS : id;
    const candidates = topLevel.filter((item) => [id, legacyId].includes(item.system.identifier));
    if (!candidates.length) {
      if (hasChakra) plan.create.push(native);
      continue;
    }

    const own = candidates.filter((item) => !inherited.has(item._id));
    const [kept] = (own.length ? own : candidates).toSorted(
      (a, b) =>
        (b.system.rank ?? 0) - (a.system.rank ?? 0) ||
        (b.system.identifier === id) - (a.system.identifier === id),
    );
    plan.delete.push(...candidates.filter((item) => item !== kept).map((item) => item._id));

    const isLegacy = kept.system.identifier !== id;
    if (!isLegacy && !kept.system.custom) continue;
    plan.update.push({
      _id: kept._id,
      ...(kept.name === kept.system.identifier && { name: native.name }),
      img: native.img,
      system: {
        custom: false,
        ...(!kept.system.ability && { ability: native.system.ability }),
        ...(isLegacy && {
          identifier: id,
          acp: native.system.acp,
          reference: native.system.reference,
        }),
      },
    });
  }
  return plan;
}

/**
 * Point an item's changes, context notes and class skills at PF1e v12's skill
 * IDs, and its change formulas at PF1e's Athletics.
 *
 * PF1e 12.1 renames its own skills on actors and world items, but not on the
 * items of unlinked tokens, where the bonus would silently stop working. Other
 * formulas need no change: PF1e's roll data still answers to its old IDs.
 *
 * @param {object} system - Item system data with record-shaped collections.
 * @returns {object|null} Flat update data, or null if unchanged.
 */
export function planSkillReferences(system) {
  const update = {};
  for (const field of ["changes", "contextNotes"]) {
    for (const [id, entry] of Object.entries(system[field] ?? {})) {
      if (!entry.target?.startsWith("skill.")) continue;
      const target = `skill.${renameSkill(entry.target.slice("skill.".length))}`;
      if (target !== entry.target) update[`system.${field}.${id}.target`] = target;
    }
  }
  for (const [id, { formula }] of Object.entries(system.changes ?? {})) {
    const next = String(formula ?? "").replace(/@skills\.ath\b/g, `@skills.${ATHLETICS}`);
    if (formula && next !== String(formula)) update[`system.changes.${id}.formula`] = next;
  }
  const classSkills = system.classSkills?.map(renameSkill);
  if (classSkills?.some((id, i) => id !== system.classSkills[i])) {
    update["system.classSkills"] = [...new Set(classSkills)];
  }
  return Object.keys(update).length ? update : null;
}
