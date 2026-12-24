/**
 * The level the Naruto rules use for an actor: its class levels or, without any, its CR.
 * A CR below 1 counts as level 1, and racial Hit Dice do not count.
 */
export function characterLevel(actor) {
  const { level, cr } = actor?.system?.details ?? {};
  const classLevels = Number(level?.value) || 0;
  if (classLevels > 0) return classLevels;
  const rating = Number(cr?.total) || 0;
  return rating > 0 ? Math.max(1, Math.floor(rating)) : 0;
}
