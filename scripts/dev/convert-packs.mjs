/**
 * Convert this module's compendiums to PF1e v12's data format, in place.
 *
 * A development tool: nothing in the module imports it. Run it as GM from the
 * browser console of a disposable world, in English, because PF1e names the
 * items it creates in the world's language:
 *
 *   const { convertModulePacks } = await import(
 *     "/modules/naruto-d20/scripts/dev/convert-packs.mjs"
 *   );
 *   await convertModulePacks();
 *
 * Then return to the setup screen and unpack. See docs/compendium-source-packing.md.
 */

import { MODULE_ID, TECHNIQUE_ITEM_TYPE } from "../core/constants.mjs";
import { SKILL_PACK_ID } from "../features/actor-stats/skills.mjs";
import { migrateActorSkills } from "../migrations/index.mjs";
import { planAthleticsReferences } from "../migrations/skills.mjs";
import { planTechniqueUpdate } from "../migrations/techniques.mjs";
import { countPending, isPending } from "../migrations/verify.mjs";
import { TARGET_RENAMES } from "./v11-ids.mjs";

/**
 * Safe to repeat: a second run writes nothing.
 *
 * @returns {Promise<{ pack: string, count: number, pending: number|null, error?: string }[]>}
 *   `pending` counts what is still unconverted, or is null if the pack failed.
 */
export async function convertModulePacks() {
  const skills = await game.packs.get(SKILL_PACK_ID).getDocuments();
  const packSkills = skills.map((doc) =>
    game.items.fromCompendium(doc, { clearOwnership: true, clearSort: true, clearFolder: true }),
  );
  const packs = game.packs.filter(
    ({ metadata }) =>
      metadata.packageName === MODULE_ID && ["Actor", "Item"].includes(metadata.type),
  );

  const results = [];
  for (const pack of packs) {
    const result = { pack: pack.collection, count: pack.index.size, pending: null };
    results.push(result);
    try {
      await pack.configure({ locked: false });
      result.pending = await convertPack(pack, packSkills);
    } catch (err) {
      result.error = err.message;
      console.error(`${MODULE_ID} | converting ${pack.collection} failed:`, err);
    } finally {
      await pack.configure({ locked: true });
    }
  }
  console.table(results);
  return results;
}

async function convertPack(pack, packSkills) {
  // PF1e skips techniques, which are not one of its types.
  await pf1.migrations.pack.migrate(pack, { unlock: true, legacy: true, noHooks: true });

  const documents = await pack.getDocuments();
  if (pack.metadata.type === "Actor") {
    for (const actor of documents) {
      await migrateActorSkills(actor, packSkills);
      const updates = plan(actor.items);
      if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
    }
  } else {
    const updates = plan(documents);
    if (updates.length) {
      await Item.implementation.updateDocuments(updates, { pack: pack.collection });
    }
  }

  const converted = await pack.getDocuments();
  return countPending(converted.flatMap((doc) => [doc, ...(doc.items ?? [])])).count;
}

function plan(items) {
  const updates = [];
  for (const item of items) {
    const update = planItem(item);
    if (update && Object.keys(update).length) updates.push({ _id: item.id, ...update });
  }
  return updates;
}

/** What PF1e's own migration does not do for an item. */
function planItem(item) {
  if (item.type === TECHNIQUE_ITEM_TYPE) return planTechniqueUpdate(item);
  // PF1e could not convert it, and refuses updates to single fields until it does.
  if (isPending(item)) return null;

  const { system } = item.toObject();
  const update = { ...planAthleticsReferences(system) };
  for (const [id, { target }] of Object.entries(system.changes ?? {})) {
    if (TARGET_RENAMES[target]) update[`system.changes.${id}.target`] = TARGET_RENAMES[target];
  }
  // PF1e lists a class only when its tag is stored.
  if (item.type === "class" && !system.tag) {
    update["system.tag"] = pf1.utils.createTag(item.name);
  }
  return update;
}
