import { getRankGrantType, rankGrantLevel } from "./buffs.mjs";
import { getRankMaintenanceFlag } from "../maintenance/buffs.mjs";
import {
  computeEffectiveRank,
  speedRankPenalty,
  speedRankValues,
  strRankValues,
} from "./effective-level.mjs";

export function registerRankRollData() {
  // Fires for actors, items and actions alike.
  Hooks.on("pf1.rollData", _onGetRollData);
}

function _onGetRollData(item, data) {
  if (item.type !== "buff" || !item.actor) return;
  const flag = getRankMaintenanceFlag(item);
  if (!flag) return;

  let level;
  if (!item.system?.active) {
    // Inactive buffs contribute no changes; inject a standalone preview so
    // the sheet's Changes tab still shows this buff's own numbers.
    level = _standaloneEffective(item, data, flag.key);
  } else {
    const { effective, carryEffective, carrierId } = computeEffectiveRank(item.actor, flag.key, {
      rollData: data,
    });
    // Only the carrier's changes apply the effective values; every other
    // active rank buff of this key is zeroed to prevent double application.
    const isCarrier = item.id === carrierId;
    level = isCarrier ? effective : 0;
    if (flag.key === "JOURYOKU") {
      data.item.strRank = {
        ...strRankValues(level),
        // Rank penalties do not lower what the character can carry.
        carryMult: strRankValues(isCarrier ? carryEffective : 0).carryMult,
      };
      return;
    }
  }

  if (flag.key === "KOUSOKU") data.item.speedRank = speedRankValues(level);
  else data.item.strRank = strRankValues(level);
}

function _standaloneEffective(item, data, key) {
  if (getRankGrantType(item) === "penalty") return 0;
  const level = rankGrantLevel(item);
  const penalty = key === "KOUSOKU" ? speedRankPenalty(item.actor, data) : 0;
  return penalty === Infinity ? 0 : Math.clamp(level - penalty, 0, 10);
}
