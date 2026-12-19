import { DISCIPLINE_SKILL_MAP } from "../actor-stats/skills.mjs";
import { markNarutoRollRerollable } from "../chat/rerolls.mjs";

/** Defensive uses require an opposed Perform check even when normal performance is automatic. */
export function hasDefensivePerformCheck(item) {
  const description = String(item?.system?.description?.value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ");
  return /\bavoiding\s+(?:an?\s+)?attacks?\b|\bdefensive\s+man(?:eu|ue)vers?\b/i.test(description);
}

export async function rollDefensivePerformCheck(actor, item) {
  const skillKey = DISCIPLINE_SKILL_MAP[item?.system?.discipline];
  if (!skillKey || !hasDefensivePerformCheck(item)) return null;

  const marker = {};
  const hook = (rollingActor, options, rolledSkill) => {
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
  Hooks.on("pf1PreActorRollSkill", hook);
  try {
    const message = await actor.rollSkill(skillKey, { narutoDefensivePerform: marker });
    await markNarutoRollRerollable(message, actor, "technique-skill-check");
    return message;
  } finally {
    Hooks.off("pf1PreActorRollSkill", hook);
  }
}
