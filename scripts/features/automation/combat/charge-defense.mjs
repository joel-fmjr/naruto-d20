import { MODULE_ID } from "../../../core/constants.mjs";

const CHARGE_PENALTY_SOURCE_ID = `${MODULE_ID}.chargeDefensePenalty`;

export function registerChargeDefensePenalty() {
  Hooks.on("pf1.action.finished", async (actionUse) => {
    if (!_isChargeActionUse(actionUse)) return;

    try {
      await applyChargeDefensePenalty(actionUse.actor);
    } catch (err) {
      console.error("naruto-d20 | failed to apply charge defense penalty:", err);
      ui.notifications.warn(game.i18n.localize("NarutoD20.Notifications.ChargeDefenseFailed"));
    }
  });
}

export async function applyChargeDefensePenalty(actor) {
  if (!actor?.isOwner) return;

  const existing = getChargeDefensePenaltyBuff(actor);
  const duration = { units: "round", value: "1", end: "turnStart" };

  if (existing) {
    await existing.update({
      "system.active": true,
      "system.duration.value": duration.value,
      "system.duration.units": duration.units,
      "system.duration.end": duration.end,
    });
    return;
  }

  await actor.createEmbeddedDocuments("Item", [_createChargePenaltyBuffData(duration)]);
}

export function getChargeDefensePenaltyBuff(actor) {
  return (
    actor?.items?.find((item) => item.flags?.[MODULE_ID]?.sourceId === CHARGE_PENALTY_SOURCE_ID) ??
    null
  );
}

function _isChargeActionUse(actionUse) {
  return (
    actionUse?.actor && actionUse.action?.hasAttack && actionUse.shared?.config?.charge === true
  );
}

function _createChargePenaltyBuffData(duration) {
  const changeId = foundry.utils.randomID(8);
  return {
    name: game.i18n.localize("NarutoD20.Common.Charge"),
    type: "buff",
    img: "systems/pf1/icons/actions/gladius.svg",
    flags: {
      [MODULE_ID]: {
        sourceId: CHARGE_PENALTY_SOURCE_ID,
      },
    },
    system: {
      description: {
        value: "",
        instructions: "",
      },
      changes: {
        [changeId]: { _id: changeId, type: "untyped", target: "ac", formula: "-2" },
      },
      subType: "temp",
      active: true,
      duration,
    },
  };
}
