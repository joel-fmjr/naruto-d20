/**
 * IDs that PF1e v12 or this module renamed, for the tools that check the
 * compendium source.
 */

import { renameSkill, SKILL_RENAMES } from "../data/skill-ids.mjs";

export { renameSkill, SKILL_RENAMES };

/** Change targets that never existed in PF1e and did nothing. */
export const TARGET_RENAMES = Object.freeze({
  "sav.fort": "fort",
  "sav.ref": "ref",
  "sav.will": "will",
});

/** The v12 form of a change or context note target. */
export function renameTarget(target) {
  if (target?.startsWith("skill.")) return `skill.${renameSkill(target.slice(6))}`;
  return TARGET_RENAMES[target] ?? target;
}
