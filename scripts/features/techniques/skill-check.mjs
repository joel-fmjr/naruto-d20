import { skipRollDialog } from "../chat/d20-check.mjs";
import { markNarutoRollRerollable } from "../chat/rerolls.mjs";

/**
 * Skill key (PF1e skill id, e.g. "blf") a technique rolls on use, or "" for none.
 * Configured in `system.automation.skillCheck`.
 */
export function techniqueSkillCheckKey(item) {
  const key = item?.system?.automation?.skillCheck;
  return typeof key === "string" ? key.trim() : "";
}

/**
 * Roll the technique's configured skill check through PF1e's native skill roll, so the
 * actor's bonuses, context notes and the roll dialog all apply. Rerollable with an Action Point.
 */
export async function rollTechniqueSkillCheck(actor, item, event = null) {
  const key = techniqueSkillCheckKey(item);
  if (!key) return null;
  const check = await actor.rollSkill(key, { skipDialog: skipRollDialog(event) });
  if (!check) return null;
  const { message } = check;
  await markNarutoRollRerollable(message, actor, "technique-skill-check");
  return message;
}
