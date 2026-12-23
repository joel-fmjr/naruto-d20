import { DISCIPLINE_SKILL_MAP } from "../actor-stats/skills.mjs";
import { skipRollDialog } from "../chat/d20-check.mjs";
import { markNarutoRollRerollable } from "../chat/rerolls.mjs";

/** Defensive uses require an opposed Perform check even when normal performance is automatic. */
export function hasDefensivePerformCheck(item) {
  const description = String(item?.system?.description?.value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ");
  return /\bavoiding\s+(?:an?\s+)?attacks?\b|\bdefensive\s+man(?:eu|ue)vers?\b/i.test(description);
}

export async function rollDefensivePerformCheck(actor, item, event = null) {
  const skillKey = DISCIPLINE_SKILL_MAP[item?.system?.discipline];
  if (!skillKey || !hasDefensivePerformCheck(item)) return null;

  const marker = {};
  const hook = (rollingActor, rolledSkill, options) => {
    if (
      rollingActor !== actor ||
      rolledSkill !== skillKey ||
      options.narutoDefensivePerform !== marker
    )
      return;
    const mastery = Number(item.system.derived?.masteryPerform) || 0;
    if (mastery > 0) {
      options.parts.push(`${mastery}[${game.i18n.localize("NarutoD20.DefensivePerform.Mastery")}]`);
    }
    options.flavor = game.i18n.format("NarutoD20.DefensivePerform.Flavor", { name: item.name });
  };
  Hooks.on("pf1.roll.skill.configure", hook);
  try {
    const check = await actor.rollSkill(skillKey, {
      narutoDefensivePerform: marker,
      skipDialog: skipRollDialog(event),
    });
    if (!check) return null;
    const { message } = check;
    await markNarutoRollRerollable(message, actor, "technique-skill-check");
    return message;
  } finally {
    Hooks.off("pf1.roll.skill.configure", hook);
  }
}
