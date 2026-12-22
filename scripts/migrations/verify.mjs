import { TECHNIQUE_ITEM_TYPE } from "../core/constants.mjs";

/** Whether PF1e still holds unsaved v11 data for this document. */
export function isPending(document) {
  return Object.keys(document.system?._pending ?? {}).length > 0;
}

/**
 * Count documents still waiting for a data migration. Techniques are excluded:
 * PF1e ignores module item types and they get their own migration.
 *
 * @param {Iterable<object>} documents
 * @returns {{ count: number, names: string[] }}
 */
export function countPending(documents) {
  const names = [];
  for (const document of documents) {
    if (document.type !== TECHNIQUE_ITEM_TYPE && isPending(document)) names.push(document.name);
  }
  return { count: names.length, names };
}
