import { MODULE_ID } from "../core/constants.mjs";
import { getRankGrantType } from "../features/automation/ranks/buffs.mjs";
import {
  MAINTENANCE_BUFF_FLAG,
  MAINTENANCE_BUFF_FLAG_PATH,
  getMaintenanceBuffFlag,
  getRankMaintenanceFlag,
} from "../features/automation/maintenance/buffs.mjs";
import { addToItemSheetPart } from "./item-sheet-parts.mjs";

const TEMPLATE = `modules/${MODULE_ID}/templates/item/rank-grant-config.hbs`;

/**
 * Inject a "Naruto Rank" section into PF1e buff item sheets so a GM can mark
 * a buff as a Speed/Strength rank grant (temporary ranks or a rank bonus).
 * Technique-created ("paid") rank buffs render read-only — their flag is
 * managed by the technique automation.
 */
export function registerRankGrantConfig() {
  // Only buff sheets inherit from here.
  addToItemSheetPart(pf1.applications.item.BuffSheetPF, "details", addRankGrant);
  Hooks.on("preUpdateItem", dropEmptyRankGrant);
}

/**
 * The form always submits both selectors, so any save of a common buff would mark it
 * with an empty grant. Save the mark only when it names a rank, and take it off when
 * the type goes back to "None".
 */
function dropEmptyRankGrant(item, changes) {
  const flags = changes.flags?.[MODULE_ID];
  const submitted = flags?.[MAINTENANCE_BUFF_FLAG];
  if (item.type !== "buff" || !submitted) return;
  if (!("key" in submitted) && !("grantType" in submitted)) return;

  const hadRank = Boolean(getRankMaintenanceFlag(item));
  if (submitted.key || (hadRank && submitted.key === undefined)) return;

  if (hadRank) {
    flags[MAINTENANCE_BUFF_FLAG] = globalThis._del;
    return;
  }
  delete flags[MAINTENANCE_BUFF_FLAG];
  if (!Object.keys(flags).length) delete changes.flags[MODULE_ID];
  if (!Object.keys(changes.flags).length) delete changes.flags;
}

async function addRankGrant(item, details, { editable }) {
  const anchor = details.querySelector('select[name="system.subType"]')?.closest(".form-group");
  if (!anchor) return;

  const flag = getRankMaintenanceFlag(item);
  // A buff some technique maintains (stance, element) is not a rank grant.
  if (!flag && getMaintenanceBuffFlag(item)?.sourceTechniqueId) return;
  const grantType = getRankGrantType(item);
  const rendered = await foundry.applications.handlebars.renderTemplate(TEMPLATE, {
    flagPath: MAINTENANCE_BUFF_FLAG_PATH,
    key: flag?.key ?? "",
    grantType: grantType === "paid" ? "paid" : (flag?.grantType ?? "temp"),
    isPaid: grantType === "paid",
    editable,
    typeOptions: {
      "": "NarutoD20.RankGrant.Type.None",
      KOUSOKU: "NarutoD20.RankGrant.Type.Speed",
      JOURYOKU: "NarutoD20.RankGrant.Type.Strength",
    },
    modeOptions: {
      temp: "NarutoD20.RankGrant.Mode.Temp",
      bonus: "NarutoD20.RankGrant.Mode.Bonus",
      penalty: "NarutoD20.RankGrant.Mode.Penalty",
    },
  });

  anchor.insertAdjacentHTML("afterend", rendered);
}
