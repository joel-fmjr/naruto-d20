import { checkAndUpdateConditions } from "../features/chakra/conditions.mjs";
import { buildRestUpdate } from "../features/chakra/rest-recovery.mjs";

export function registerRestHook() {
  // Join PF1e's own batch, so chakra and hit points recover together.
  Hooks.on("pf1.rest.configure", (actor, options, operations) => {
    // Batch updates address actors by ID, which for an unlinked token is its
    // base actor. Tokens are updated after the rest instead.
    if (actor.isToken) return;
    const update = buildRestUpdate(actor, options);
    if (!update) return;
    operations.push({
      action: "update",
      documentName: "Actor",
      pack: actor.pack,
      updates: [{ _id: actor.id, ...foundry.utils.expandObject(update) }],
    });
  });

  Hooks.on("pf1.rest", async (actor, options) => {
    if (actor.isToken) {
      const update = buildRestUpdate(actor, options);
      if (update) await actor.update(update);
    }
    await checkAndUpdateConditions(actor);
  });
}
