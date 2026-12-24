import { getMaintenanceBuffFlag } from "./buffs.mjs";

/**
 * When a maintained buff started counting. Round numbers restart in every combat, so
 * the start round only means something together with its combat. Both are null outside
 * of combat: the buff starts counting on its owner's next turn. The start time tells how
 * long the buff has lasted by then.
 */
export function startUpkeepClock(combat = game.combat) {
  return {
    combatId: combat?.id ?? null,
    startRound: combat?.round ?? null,
    startTime: game.time.worldTime,
  };
}

/**
 * Read a buff's upkeep on its owner's turn.
 * - due: its upkeep is charged this turn.
 * - roundsLeft: rounds until it ends, or Infinity without a duration.
 * - restart: flag values to save first, when the buff was not counting in this combat.
 */
export function readUpkeepClock(buff, combat) {
  const flag = getMaintenanceBuffFlag(buff);
  const hasDuration = flag.model === "duration";
  const round = Number(combat.round) || 0;
  const counting =
    (flag.startRound ?? null) !== null && (flag.combatId ?? null) === (combat.id ?? null);

  if (!counting) {
    const restart = { ...startUpkeepClock(combat), startRound: round };
    // Without a duration, the turn that starts the count is free.
    if (!hasDuration) return { due: false, roundsLeft: Infinity, restart };
    const roundsLeft = roundsLeftOnTheClock(flag);
    Object.assign(restart, { totalRounds: roundsLeft, lastUpkeepRound: null });
    return { due: roundsLeft > 0, roundsLeft, restart };
  }

  const elapsed = round - flag.startRound;
  const roundsLeft = hasDuration ? flag.totalRounds - elapsed : Infinity;
  const due =
    roundsLeft > 0 &&
    elapsed % Math.max(1, Number(flag.interval) || 1) === 0 &&
    (hasDuration ? flag.lastUpkeepRound !== round : elapsed > 0);
  return { due, roundsLeft, restart: null };
}

/** Across combats only the world time tells how long the buff has lasted. */
function roundsLeftOnTheClock({ totalRounds, startTime }) {
  const now = game.time.worldTime;
  const elapsed = Math.floor((now - (startTime ?? now)) / CONFIG.time.roundTime);
  return totalRounds - Math.max(0, elapsed);
}
