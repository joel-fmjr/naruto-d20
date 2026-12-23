import { takeTokenActorUpdates } from "../core/pf1-workarounds.mjs";
import { checkAndUpdateConditions } from "../features/chakra/conditions.mjs";
import { buildRestUpdate } from "../features/chakra/rest-recovery.mjs";

export function registerRestHook() {
  Hooks.on("pf1.rest.configure", (actor, options, operations) => {
    const chakra = foundry.utils.expandObject(buildRestUpdate(actor, options) ?? {});
    if (actor.isToken) return restToken(actor, operations, chakra);
    if (!Object.keys(chakra).length) return;
    // Join PF1e's own batch, so chakra and hit points recover together.
    operations.push({
      action: "update",
      documentName: "Actor",
      pack: actor.pack,
      updates: [{ _id: actor.id, ...chakra }],
    });
  });

  Hooks.on("pf1.rest", async (actor) => {
    if (!actor.isToken) await checkAndUpdateConditions(actor);
  });
}

/**
 * Rest an unlinked token outside PF1e's batch, which can only reach its base
 * actor. This cannot wait for `pf1.rest`: PF1e skips it when the batch is empty.
 */
async function restToken(actor, operations, chakra) {
  const update = foundry.utils.mergeObject(takeTokenActorUpdates(actor, operations), chakra);
  if (Object.keys(update).length) await actor.update(update);
  await checkAndUpdateConditions(actor);
}
