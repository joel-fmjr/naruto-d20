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

  for (const native of packSkills) {
    const id = native.system.identifier;
    const legacyId = id === ATHLETICS ? LEGACY_ATHLETICS : id;
    const isLegacy = (item) => item.name === legacyId || item.system.identifier !== id;

    // An unlinked token can hold its own copy next to the one it inherits.
    const owned = skillItems.filter((item) => [id, legacyId].includes(item.system.identifier));
    if (!owned.length) {
      if (hasChakra) plan.create.push(native);
      continue;
    }

    const item = owned.find((candidate) => !isLegacy(candidate)) ?? owned[0];
    const best = owned.reduce((a, b) => ((b.system.rank ?? 0) > (a.system.rank ?? 0) ? b : a));
    plan.delete.push(...owned.filter((other) => other !== item).map((other) => other._id));

    if (isLegacy(item)) {
      // The compendium's own rank is always 0: never copy it over the actor's.
      const { ability, ...rules } = native.system;
      const renamed = item.name === legacyId;
      plan.update.push({
        _id: item._id,
        ...(renamed && { name: native.name, img: native.img }),
        system: {
          ...rules,
          rank: best.system.rank ?? 0,
          ability: item.system.ability || ability,
          custom: false,
        },
      });
    } else if (best !== item) {
      plan.update.push({ _id: item._id, system: { rank: best.system.rank } });
    }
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
