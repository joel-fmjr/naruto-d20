import { MAIN_DISCIPLINES, MODULE_ID } from "../core/constants.mjs";
import { checkPack, createChoiceFilter, createPackBrowser } from "./browser-shared.mjs";

const PACK_ID = `${MODULE_ID}.feats`;
const DISCIPLINE_LABEL = "NarutoD20.Technique.Type.Label";

/** Our feat browser, built once `pf1` exists. */
function createFeatBrowser() {
  const { feat } = pf1.applications.compendiumBrowser.filters;

  return class NarutoFeatBrowser extends createPackBrowser({
    packId: PACK_ID,
    titleKey: "NarutoD20.App.BrowseFeats",
    expanded: feat.FeatTypeFilter.id,
    indexFields: ["system.description.summary"],
  }) {
    static filterClasses = [
      feat.FeatTypeFilter,
      createChoiceFilter({
        id: "discipline",
        type: "feat",
        label: DISCIPLINE_LABEL,
        field: `flags.${MODULE_ID}.discipline`,
        choices: () => Object.fromEntries(MAIN_DISCIPLINES.map((name) => [name, name])),
      }),
      createChoiceFilter({
        id: "abilityType",
        type: "feat",
        label: "NarutoD20.App.Browser.AbilityType",
        field: "system.abilityType",
        choices: () =>
          Object.fromEntries(
            Object.entries(pf1.config.abilityTypes)
              .filter(([key]) => key !== "na")
              .map(([key, { short }]) => [key, short]),
          ),
      }),
    ];

    static _mapEntry(entry, pack) {
      const result = super._mapEntry(entry, pack);
      const { subType } = result.system;
      result.details.push({
        id: "featType",
        label: "PF1.Type",
        value: pf1.config.featTypes[subType] ?? subType,
      });
      const discipline = result.flags?.[MODULE_ID]?.discipline;
      if (discipline) {
        result.details.push({ id: "discipline", label: DISCIPLINE_LABEL, value: discipline });
      }
      return result;
    }
  };
}

let browser;

/** Open the feat browser, filtered by feat type when given. */
export async function openFeatBrowser({ subType } = {}) {
  if (!checkPack(PACK_ID, "NarutoD20.Notifications.FeatsCompendiumNotFound")) return;
  browser ??= new (createFeatBrowser())();
  return browser.openWith(subType ? { featType: [subType] } : {});
}
