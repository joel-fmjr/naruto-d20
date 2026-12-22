const LEGACY_ATHLETICS = "ath";
const ATHLETICS = "athletics";

/**
 * Plan how one actor's skill items change after PF1e turned its old skills into
 * items. PF1e names skills it does not know by their raw ID and marks them
 * custom. Pure and safe to repeat.
 *
 * @param {object[]} skillItems - The actor's skill item data.
 * @param {object[]} packSkills - Item data from this module's skill compendium.
 * @param {{ hasChakra: boolean }} options - Whether to add missing skills.
 * @returns {{ create: object[], update: object[], delete: string[] }}
 */
export function planSkillMigration(skillItems, packSkills, { hasChakra }) {
  const plan = { create: [], update: [], delete: [] };
  const byId = new Map(skillItems.map((item) => [item.system.identifier, item]));

  for (const native of packSkills) {
    const id = native.system.identifier;
    const legacyId = id === ATHLETICS ? LEGACY_ATHLETICS : id;
    const legacy = byId.get(legacyId);
    const current = byId.get(id);

    if (legacyId !== id && legacy && current) {
      const rank = legacy.system.rank ?? 0;
      if (rank > (current.system.rank ?? 0)) {
        plan.update.push({ _id: current._id, system: { rank } });
      }
      plan.delete.push(legacy._id);
      continue;
    }

    const item = current ?? legacy;
    if (!item) {
      if (hasChakra) plan.create.push(native);
      continue;
    }

    const converted = item.name === legacyId;
    if (!converted && item.system.identifier === id) continue;
    const { ability, ...rules } = native.system;
    plan.update.push({
      _id: item._id,
      ...(converted && { name: native.name, img: native.img }),
      system: { ...rules, ability: item.system.ability || ability, custom: false },
    });
  }
  return plan;
}

/**
 * Point changes and context notes at PF1e's Athletics.
 *
 * @param {object} system - Item system data with record-shaped collections.
 * @returns {Record<string, string>|null} Flat update data, or null if unchanged.
 */
export function planChangeTargets(system) {
  const update = {};
  for (const field of ["changes", "contextNotes"]) {
    for (const [id, entry] of Object.entries(system[field] ?? {})) {
      if (entry.target === `skill.${LEGACY_ATHLETICS}`) {
        update[`system.${field}.${id}.target`] = `skill.${ATHLETICS}`;
      }
    }
  }
  return Object.keys(update).length ? update : null;
}
