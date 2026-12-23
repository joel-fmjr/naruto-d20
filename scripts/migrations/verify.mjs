/** Whether this document still holds converted but unsaved v11 data. */
export function isPending(document) {
  return Object.keys(document.system?._pending ?? {}).length > 0;
}

/**
 * Count documents still waiting for a data migration.
 *
 * @param {Iterable<object>} documents
 * @returns {{ count: number, names: string[] }}
 */
export function countPending(documents) {
  const names = [];
  for (const document of documents) {
    if (isPending(document)) names.push(document.name);
  }
  return { count: names.length, names };
}
