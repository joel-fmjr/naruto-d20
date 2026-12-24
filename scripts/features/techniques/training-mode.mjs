/**
 * What keeps training data right when the world's training mode changes.
 */

import { TECHNIQUE_ITEM_TYPE } from "../../core/constants.mjs";
import { PROGRESSION_MODES } from "../../data/training-progression.mjs";
import { buildLearningView } from "./learn.mjs";
import { buildMasteryView } from "./master.mjs";

const COUNTED_FIELDS = ["progress", "attemptsUsed", "successesOverride"];

const asNumber = (value) => (value === null || value === undefined || value === "" ? null : +value);

/**
 * The sheet shows a run converted to the current mode. Saving some other field
 * must not store those converted numbers over the original ones; editing one of
 * them stores all of them, counted in the current mode.
 */
export function keepStoredTraining(data, item) {
  const runs = { "system.learning": buildLearningView, "system.masteryLearning": buildMasteryView };
  for (const [path, buildView] of Object.entries(runs)) {
    const fields = COUNTED_FIELDS.filter((field) => `${path}.${field}` in data);
    if (!fields.length) continue; // only the GM's form has them
    const view = buildView(item, item.actor);
    if (fields.some((field) => asNumber(data[`${path}.${field}`]) !== asNumber(view[field]))) {
      data[`${path}.mode`] = view.mode;
    } else {
      for (const field of fields) delete data[`${path}.${field}`];
    }
  }
}

/** Updates that write `mode` on the runs of `items` that do not say how they were counted. */
export function buildModeStamps(items, mode) {
  const updates = [];
  for (const item of items) {
    if (item.type !== TECHNIQUE_ITEM_TYPE) continue;
    const update = {};
    for (const key of ["learning", "masteryLearning"]) {
      const run = item.system[key];
      if (run && !run.mode && COUNTED_FIELDS.some((field) => run[field] > 0)) {
        update[`system.${key}.mode`] = mode;
      }
    }
    if (Object.keys(update).length) updates.push({ _id: item.id, ...update });
  }
  return updates;
}

async function stampTrainings(mode) {
  const stamp = async (actor) => {
    const updates = buildModeStamps(actor.items, mode);
    if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
  };
  for (const actor of game.actors) await stamp(actor);
  // After the actors: an unlinked token only needs its own what it does not inherit.
  for (const scene of game.scenes) {
    for (const token of scene.tokens) {
      if (!token.actorLink && token.actor) await stamp(token.actor);
    }
  }
  const updates = buildModeStamps(game.items, mode);
  if (updates.length) await Item.implementation.updateDocuments(updates);
}

function renderOpenSheets() {
  for (const app of foundry.applications.instances.values()) {
    if (app.document instanceof Actor || app.document?.type === TECHNIQUE_ITEM_TYPE) app.render();
  }
}

/** `mode` is the new value of the setting; what has no mode yet was counted in the other one. */
export async function onTrainingModeChange(mode) {
  const { STANDARD, FOUR_HOUR_BLOCKS } = PROGRESSION_MODES;
  if (game.users.activeGM?.isSelf) {
    await stampTrainings(mode === STANDARD ? FOUR_HOUR_BLOCKS : STANDARD);
  }
  renderOpenSheets();
}
