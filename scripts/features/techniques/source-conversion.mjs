import { fillThreatRange } from "../../core/pf1-workarounds.mjs";
import { normalizeActionIds } from "./action-ids.mjs";

/** Foundry's CONST.SORT_INTEGER_DENSITY, which PF1e spaces its actions by. */
const SORT_DENSITY = 100_000;

/** Our lists that became records, and the marker PF1e sets for each. */
const RECORD_FIELDS = { actions: "actions", changes: "changes", scriptCalls: "scripts" };

/**
 * Convert v11 technique data to PF1e v12's shape, in place.
 *
 * PF1e converts these lists too, but gives every row a new random ID each time
 * unsaved data is loaded, which breaks macros and chat cards that point at an
 * action. Converting first keeps the IDs. As in PF1e, `_pending` marks data that
 * must be saved as a whole before anything else may update it.
 *
 * Pure and safe to repeat. Also runs on partial updates, so it only touches
 * what is there.
 *
 * @param {object} source - Technique `system` data.
 * @returns {object} The same object.
 */
export function convertTechniqueSource(source) {
  for (const [field, marker] of Object.entries(RECORD_FIELDS)) {
    if (!Array.isArray(source[field])) continue;
    source[field] = toRecord(source[field], { sorted: field === "actions" });
    source._pending = { ...source._pending, [marker]: true };
  }

  const booleans = source.flags?.boolean;
  if (booleans && !Array.isArray(booleans)) {
    source.flags.boolean = Object.keys(booleans).filter((key) => booleans[key]);
  }
  return source;
}

/** Only actions have a `sort` in PF1e; other rows keep the record's order. */
function toRecord(rows, { sorted }) {
  if (sorted) rows.forEach(fillThreatRange);
  const { actions: identified } = normalizeActionIds(
    rows.filter((row) => row && typeof row === "object"),
  );
  return Object.fromEntries(
    identified.map((row, index) => [
      row._id,
      sorted ? { ...row, sort: index * SORT_DENSITY } : row,
    ]),
  );
}
