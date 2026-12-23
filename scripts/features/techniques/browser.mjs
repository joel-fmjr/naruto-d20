import { MAIN_DISCIPLINES, MODULE_ID, TECHNIQUE_ITEM_TYPE } from "../../core/constants.mjs";
import {
  checkPack,
  createChoiceFilter,
  createFlagFilter,
  createPackBrowser,
} from "../../ui/browser-shared.mjs";
import { openActorWindow } from "../../ui/dialogs.mjs";
import { learnTechniqueViaEmpathy } from "./learn.mjs";
import { COMPLEXITY_TABLE, computeTechniqueDerived } from "./model.mjs";

const PACK_ID = `${MODULE_ID}.techniques`;
const MISSING_KEY = "NarutoD20.Notifications.TechniqueCompendiumNotFound";
const RANK_LABEL = "NarutoD20.Technique.Rank.Label";
const DISCIPLINE_LABEL = "NarutoD20.Technique.Type.Label";

const SPECIAL_FLAGS = {
  isHijutsu: "Hijutsu",
  isKinjutsu: "Kinjutsu",
  isCombination: "Combination",
};

const COMPONENT_FLAGS = {
  compHandSeals: "NarutoD20.Technique.Components.HandSeals.Label",
  compHalfSeals: "NarutoD20.Technique.Components.HalfSeals.Label",
  compConcentration: "NarutoD20.Technique.Components.Concentration.Label",
  compMobility: "NarutoD20.Technique.Components.Mobility.Label",
  compFocus: "NarutoD20.Technique.Components.MaterialFocus.Label",
  compEmpower: "NarutoD20.Technique.Components.Empower.Label",
  compMastery: "NarutoD20.Technique.Components.Mastery.Label",
  compExpendable: "NarutoD20.Technique.Components.Expendable.Label",
  compPhysical: "NarutoD20.Technique.Components.PhysicalHealth.Label",
  compXpCost: "NarutoD20.Technique.Components.XpCost.Label",
};

const RANKS = Array.from({ length: 15 }, (_, i) => String(i + 1));
const sameLabels = (keys) => Object.fromEntries(keys.map((key) => [key, key]));

function createFilters() {
  const type = TECHNIQUE_ITEM_TYPE;
  return [
    createChoiceFilter({
      id: "discipline",
      type,
      label: DISCIPLINE_LABEL,
      field: "system.discipline",
      choices: () => sameLabels(MAIN_DISCIPLINES),
    }),
    createChoiceFilter({
      id: "rank",
      type,
      label: RANK_LABEL,
      field: "system.rank",
      choices: () => {
        const label = game.i18n.localize(RANK_LABEL);
        return Object.fromEntries(RANKS.map((rank) => [rank, `${label} ${rank}`]));
      },
    }),
    createChoiceFilter({
      id: "complexity",
      type,
      label: "NarutoD20.Technique.Complexity.Label",
      field: "system.complexity",
      choices: () => sameLabels(Object.keys(COMPLEXITY_TABLE)),
    }),
    createFlagFilter({
      id: "special",
      type,
      label: "NarutoD20.App.Browser.Special",
      choices: SPECIAL_FLAGS,
    }),
    createFlagFilter({
      id: "components",
      type,
      label: "NarutoD20.Technique.Components.Legend",
      choices: COMPONENT_FLAGS,
    }),
  ];
}

/** Our technique browser and its Empathy variant, built once `pf1` exists. */
function createBrowsers() {
  class NarutoTechniqueBrowser extends createPackBrowser({
    packId: PACK_ID,
    titleKey: "NarutoD20.App.BrowseTechniques",
    expanded: "rank",
  }) {
    static filterClasses = createFilters();
    static sortOrders = {
      ...super.sortOrders,
      rank: { property: "system.rank", label: RANK_LABEL, numeric: true },
    };

    static _mapEntry(entry, pack) {
      const result = super._mapEntry(entry, pack);
      const { rank, discipline } = result.system;
      result.details.push(
        { id: "rank", label: RANK_LABEL, value: rank },
        { id: "discipline", label: DISCIPLINE_LABEL, value: discipline },
      );
      return result;
    }
  }

  /** Picks a technique for `actor` to learn by spending Empathy Points. */
  class NarutoEmpathyBrowser extends NarutoTechniqueBrowser {
    constructor({ actor, ...options }) {
      super(options);
      this.actor = actor;
    }

    get title() {
      return `${game.i18n.localize("NarutoD20.App.LearnWithEmpathy")} — ${this.actor.name}`;
    }

    static _mapEntry(entry, pack) {
      const result = super._mapEntry(entry, pack);
      result.details.push({
        id: "empathyCost",
        icon: "fa-solid fa-hand-holding-heart",
        label: "NarutoD20.App.Browser.LearnForEmpathy",
        value: computeTechniqueDerived(result.system).empathyCost,
      });
      return result;
    }

    async _onClickEntry(event) {
      if (!event.target.closest('[data-detail="empathyCost"]')) return super._onClickEntry(event);
      const technique = await fromUuid(event.target.closest(".directory-item").dataset.uuid);
      if (technique) await learnTechniqueViaEmpathy(this.actor, technique);
    }
  }

  return { NarutoTechniqueBrowser, NarutoEmpathyBrowser };
}

let classes;
let browser;

/** Open the technique browser, filtered by `rank` when given. */
export async function openTechniqueBrowser({ rank } = {}) {
  if (!checkPack(PACK_ID, MISSING_KEY)) return;
  classes ??= createBrowsers();
  browser ??= new classes.NarutoTechniqueBrowser();
  return browser.openWith(rank ? { rank: [String(rank)] } : {});
}

/** Open the browser where `actor` learns techniques with Empathy Points. */
export async function openEmpathyBrowser(actor) {
  if (!checkPack(PACK_ID, MISSING_KEY)) return;
  classes ??= createBrowsers();
  return openActorWindow(
    "naruto-empathy-browser",
    actor,
    (id) => new classes.NarutoEmpathyBrowser({ actor, id }),
  );
}
