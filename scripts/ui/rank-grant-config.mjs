import { MODULE_ID } from "../core/constants.mjs";
import { getRankGrantType } from "../features/automation/ranks/buffs.mjs";
import {
  MAINTENANCE_BUFF_FLAG_PATH,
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
}

async function addRankGrant(item, details, { editable }) {
  const anchor = details.querySelector('select[name="system.subType"]')?.closest(".form-group");
  if (!anchor) return;

  const flag = getRankMaintenanceFlag(item);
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
