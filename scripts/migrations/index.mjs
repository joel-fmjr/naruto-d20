import { MODULE_ID, TECHNIQUE_ITEM_TYPE } from "../core/constants.mjs";
import { runMaintenanceMigrations } from "../data/maintenance-migration.mjs";
import { SKILL_PACK_ID } from "../features/actor-stats/skills.mjs";
import { planAthleticsReferences, planSkillMigration } from "./skills.mjs";
import { countPending, isPending } from "./verify.mjs";

const BACKGROUND_SKILL_PACK_ID = "pf1.skills-background";

export const MIGRATION_SETTING = "migrationVersion";
export const MIGRATION_VERSION = 1;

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

  await attempt("maintenance", runMaintenanceMigrations);
  if (version < 1) await attempt("skill settings", migrateSkillSettings);

  let packSkills = null;
  await attempt("skill compendium", async () => {
    const skills = await game.packs.get(SKILL_PACK_ID).getDocuments();
    packSkills = skills.map((doc) =>
      game.items.fromCompendium(doc, { clearOwnership: true, clearSort: true, clearFolder: true }),
    );
  });

  const documents = [];
  const migrate = async (doc, options) => {
    documents.push(doc, ...(doc.documentName === "Actor" ? doc.items : []));
    await attempt(doc.name, () =>
      doc.documentName === "Actor" ? migrateActor(doc, packSkills, options) : migrateItem(doc),
    );
  };

  // World actors first: unlinked tokens inherit their items.
  for (const actor of game.actors) await migrate(actor);
  for (const scene of game.scenes) {
    for (const token of scene.tokens) {
      if (token.actorLink || !token.actor) continue;
      const inherited = new Set([...(token.baseActor?.items ?? [])].map((item) => item.id));
      await migrate(token.actor, { inherited });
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

  const pending = countPending(documents);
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

async function migrateItem(item) {
  if (hasOnlyEmptyCharges(item)) await item.update({ "system._pending": globalThis._del });
  const update = athleticsUpdate(item);
  if (update) await item.update(update);
}

async function migrateActor(actor, packSkills, { inherited } = {}) {
  // PF1e has not converted this actor yet; its old skills would be lost.
  if (isPending(actor)) return;

  const itemUpdates = [];
  for (const item of actor.items) {
    const update = athleticsUpdate(item);
    if (update) itemUpdates.push({ _id: item.id, ...update });
  }
  if (itemUpdates.length) await actor.updateEmbeddedDocuments("Item", itemUpdates);

  if (!packSkills || !["character", "npc"].includes(actor.type)) return;
  const skillItems = [...actor.items]
    .filter((item) => item.type === "skill")
    .map((item) => item.toObject());
  const hasChakra = actor.flags?.[MODULE_ID]?.hasChakra ?? true;
  const plan = planSkillMigration(skillItems, packSkills, { hasChakra, inherited });
  if (plan.update.length) await actor.updateEmbeddedDocuments("Item", plan.update);
  if (plan.create.length) await actor.createEmbeddedDocuments("Item", plan.create);
  if (plan.delete.length) await actor.deleteEmbeddedDocuments("Item", plan.delete);
}

function athleticsUpdate(item) {
  if (item.type === TECHNIQUE_ITEM_TYPE || isPending(item)) return null;
  return planAthleticsReferences(item.toObject().system);
}
