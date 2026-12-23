import { MODULE_ID, TECHNIQUE_ITEM_TYPE } from "../core/constants.mjs";
import { runMaintenanceMigrations } from "../data/maintenance-migration.mjs";
import { SKILL_PACK_ID } from "../features/actor-stats/skills.mjs";
import { planSkillReferences, planSkillMigration } from "./skills.mjs";
import { planTechniqueUpdate } from "./techniques.mjs";
import { countPending, isPending } from "./verify.mjs";

const BACKGROUND_SKILL_PACK_ID = "pf1.skills-background";

export const MIGRATION_SETTING = "migrationVersion";
/** 1: skills and settings. 2: techniques. */
export const MIGRATION_VERSION = 2;

/**
 * Bring the world up to this module's current data. Runs in `pf1.ready`, after
 * PF1e's own migration. The version is recorded only when every document was
 * migrated, so an incomplete run is reported and retried on the next load.
 */
export async function runModuleMigrations() {
  if (!game.user.isActiveGM) return;
  const version = Number(game.settings.get(MODULE_ID, MIGRATION_SETTING)) || 0;
  if (version >= MIGRATION_VERSION) return;

  const failures = [];
  const attempt = async (label, step) => {
    try {
      await step();
    } catch (err) {
      failures.push(label);
      console.error(`${MODULE_ID} | migration | ${label} failed:`, err);
    }
  };

  const needsSkills = version < 1;
  let packSkills = null;
  if (needsSkills) {
    await attempt("skill settings", migrateSkillSettings);
    await attempt("skill compendium", async () => {
      const skills = await game.packs.get(SKILL_PACK_ID).getDocuments();
      packSkills = skills.map((doc) =>
        game.items.fromCompendium(doc, {
          clearOwnership: true,
          clearSort: true,
          clearFolder: true,
        }),
      );
    });
  }

  const documents = [];
  const migrate = async (doc, { inherited, owns = () => true } = {}) => {
    if (doc.documentName !== "Actor") {
      documents.push(doc);
      await attempt(doc.name, () => migrateItem(doc, { needsSkills }));
      return;
    }
    // A token's inherited techniques are the base actor's to save. Saving them
    // here would copy them into the token and cut the tie.
    const items = [...doc.items].filter((i) => i.type !== TECHNIQUE_ITEM_TYPE || owns(i.id));
    documents.push(doc, ...items);
    await attempt(doc.name, async () => {
      // PF1e has not converted this actor yet; its old skills would be lost.
      if (isPending(doc)) return;
      if (needsSkills) await migrateActorSkills(doc, packSkills, { inherited });
      const updates = plan(items, planTechniqueUpdate);
      if (updates.length) await doc.updateEmbeddedDocuments("Item", updates);
    });
  };

  // World actors first: unlinked tokens inherit their items.
  for (const actor of game.actors) await migrate(actor);
  for (const scene of game.scenes) {
    for (const token of scene.tokens) {
      if (token.actorLink || !token.actor) continue;
      const inherited = new Set([...(token.baseActor?.items ?? [])].map((item) => item.id));
      const owns = (id) => token.delta?.items.manages(id) ?? true;
      await migrate(token.actor, { inherited, owns });
    }
  }
  for (const item of game.items) await migrate(item);

  // Like PF1e, leave locked compendiums alone, but say so.
  const lockedPacks = [];
  for (const pack of game.packs.values()) {
    const { packageType, type, label } = pack.metadata;
    if (packageType !== "world" || !["Actor", "Item"].includes(type)) continue;
    if (pack.locked) {
      lockedPacks.push(label);
      continue;
    }
    await attempt(label, async () => {
      for (const doc of await pack.getDocuments()) await migrate(doc);
    });
  }
  if (lockedPacks.length) {
    ui.notifications.warn(
      game.i18n.format("NarutoD20.Migration.LockedPacks", { packs: lockedPacks.join(", ") }),
      { permanent: true },
    );
  }

  // Updates single fields, which PF1e refuses while a technique is unsaved.
  const pending = countPending(documents);
  if (!failures.length && !pending.count) await attempt("maintenance", runMaintenanceMigrations);

  if (failures.length || pending.count) {
    console.warn(`${MODULE_ID} | migration incomplete`, { failures, pending: pending.names });
    ui.notifications.warn(
      game.i18n.format("NarutoD20.Migration.Incomplete", {
        count: failures.length + pending.count,
      }),
      { permanent: true },
    );
    return;
  }
  await game.settings.set(MODULE_ID, MIGRATION_SETTING, MIGRATION_VERSION);
}

/**
 * Offer our skills to new actors, leaving the GM's other choices alone. PF1e's
 * migration turns on background skills but not the skill sets that list them,
 * which leaves the Background tab empty.
 */
async function migrateSkillSettings() {
  const config = game.settings.get("pf1", "skills").toObject();
  const packs = [
    ...new Set([
      ...config.packs,
      ...(config.background ? [BACKGROUND_SKILL_PACK_ID] : []),
      SKILL_PACK_ID,
    ]),
  ];
  const sets = config.sets || config.background;
  if (packs.length === config.packs.length && sets === config.sets) return;
  await game.settings.set("pf1", "skills", { ...config, packs, sets });
}

/**
 * PF1e 12.1 clears the `charges` marker on actor items only. On world items an
 * empty one stays behind and makes PF1e refuse every later edit.
 */
function hasOnlyEmptyCharges(item) {
  const { charges, ...rest } = item.system._pending ?? {};
  return Array.isArray(charges) && !charges.length && !Object.keys(rest).length;
}

async function migrateItem(item, { needsSkills }) {
  if (needsSkills) {
    if (hasOnlyEmptyCharges(item)) await item.update({ "system._pending": globalThis._del });
    const update = skillReferenceUpdate(item);
    if (update) await item.update(update);
  }
  const update = planTechniqueUpdate(item);
  if (update) await item.update(update);
}

/** Collect one embedded update per item that `planItem` has something for. */
function plan(items, planItem) {
  const updates = [];
  for (const item of items) {
    const update = planItem(item);
    if (update) updates.push({ _id: item.id, ...update });
  }
  return updates;
}

/** Fix the skills PF1e created on an actor, and the items that point at Athletics. */
export async function migrateActorSkills(actor, packSkills, { inherited } = {}) {
  const itemUpdates = plan(actor.items, skillReferenceUpdate);
  if (itemUpdates.length) await actor.updateEmbeddedDocuments("Item", itemUpdates);

  if (!packSkills || !["character", "npc"].includes(actor.type)) return;
  const skillItems = [...actor.items]
    .filter((item) => item.type === "skill")
    .map((item) => item.toObject());
  const hasChakra = actor.flags?.[MODULE_ID]?.hasChakra ?? true;
  const skills = planSkillMigration(skillItems, packSkills, { hasChakra, inherited });
  if (skills.update.length) await actor.updateEmbeddedDocuments("Item", skills.update);
  if (skills.create.length) await actor.createEmbeddedDocuments("Item", skills.create);
  if (skills.delete.length) await actor.deleteEmbeddedDocuments("Item", skills.delete);
}

function skillReferenceUpdate(item) {
  if (item.type === TECHNIQUE_ITEM_TYPE || isPending(item)) return null;
  return planSkillReferences(item.toObject().system);
}
