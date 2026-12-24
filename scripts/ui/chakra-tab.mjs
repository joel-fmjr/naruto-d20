import { MAIN_DISCIPLINES, MODULE_ID, TECHNIQUE_ITEM_TYPE } from "../core/constants.mjs";
import { TechniqueSynckitApp } from "../features/techniques/sync-app.mjs";
import { buildLearningView } from "../features/techniques/learn.mjs";
import { characterLevel } from "../features/actor-stats/character-level.mjs";

const CHAKRA_PART = {
  template: `modules/${MODULE_ID}/templates/actor/chakra-tab.hbs`,
  // NPC Lite scrolls the whole tab ("") instead of the technique list.
  scrollable: ["", ".techniques-body"],
};

const ACTIVATION_ABBREV = {
  standard: "Std",
  full: "Full",
  swift: "Swf",
  immediate: "Imm",
  free: "Free",
  ritual: "Ritual",
};

const COMP_MAP = [
  ["compHandSeals", "H"],
  ["compHalfSeals", "HS"],
  ["compConcentration", "C"],
  ["compMobility", "Mob"],
  ["compFocus", "F"],
  ["compEmpower", "E"],
  ["compMastery", "Mas"],
  ["compExpendable", "Exp"],
  ["compPhysical", "P"],
  ["compXpCost", "XP"],
];

function _prepareTechniques(actor) {
  const items = actor.items
    .filter((i) => i.type === TECHNIQUE_ITEM_TYPE)
    .sort((a, b) => a.system.rank - b.system.rank || a.name.localeCompare(b.name));
  const enforceLearning = game.settings.get(MODULE_ID, "enforceLearning");
  const learningMode = game.settings.get(MODULE_ID, "learningProgressionMode");

  const groupByRank = (list) => {
    const map = new Map();
    for (const item of list) {
      const rank = item.system.rank ?? 1;
      const learning = buildLearningView(item, actor, learningMode);
      if (!map.has(rank)) map.set(rank, []);
      map.get(rank).push({
        id: item.id,
        name: item.name,
        img: item.img,
        complexity: item.system.complexity,
        chakraCost: item.system.chakraCost,
        performDC: item.system.derived.performDC,
        hasActions: (item.actions?.size ?? 0) > 0,
        activation: ACTIVATION_ABBREV[item.system.activation] ?? item.system.activation ?? "",
        components: COMP_MAP.filter(([k]) => item.system[k])
          .map(([, a]) => a)
          .join(", "),
        discipline: item.system.discipline ?? "",
        learning,
        canUse: !enforceLearning || learning.effectivelyLearned,
      });
    }
    return [...map.entries()].sort(([a], [b]) => a - b).map(([rank, rows]) => ({ rank, rows }));
  };

  return {
    tabs: [
      {
        key: "all",
        label: game.i18n.localize("NarutoD20.ChakraTab.All"),
        groups: groupByRank(items),
      },
      ...MAIN_DISCIPLINES.map((disc) => ({
        key: disc.toLowerCase().replace(/\s+/g, "-"),
        label: disc,
        groups: groupByRank(items.filter((t) => t.system.discipline === disc)),
      })),
      {
        key: "other",
        label: "Other",
        groups: groupByRank(items.filter((t) => !MAIN_DISCIPLINES.includes(t.system.discipline))),
      },
    ],
    count: items.length,
  };
}

/**
 * Add the Chakra part and tab to the character, NPC and NPC Lite sheets.
 * Must run at "setup", before the first sheet is opened.
 */
export function registerChakraTab() {
  const { CharacterSheetPF, NPCSheetPF, NPCLiteSheetPF, abstract } = pf1.applications.actor;

  // PF1e's sheets share these objects through inheritance, so each class gets its own copy.
  for (const Sheet of [CharacterSheetPF, NPCSheetPF, NPCLiteSheetPF]) {
    const { primary } = Sheet.TABS;
    Sheet.PARTS = { ...Sheet.PARTS, chakra: CHAKRA_PART };
    Sheet.TABS = {
      ...Sheet.TABS,
      primary: {
        ...primary,
        tabs: [...primary.tabs, { id: "chakra", label: "NarutoD20.ChakraTab.Label" }],
      },
    };
  }

  // The three classes above, and only they, inherit these methods from here.
  const proto = abstract.BaseCharacterSheetPF.prototype;
  const { _getTabsConfig, _configureRenderParts, _preparePartContext } = proto;

  proto._getTabsConfig = function (group) {
    const config = _getTabsConfig.call(this, group);
    if (group === "primary" && !hasChakra(this.actor)) {
      config.tabs = config.tabs.filter((tab) => tab.id !== "chakra");
    }
    return config;
  };

  proto._configureRenderParts = function (options) {
    const parts = _configureRenderParts.call(this, options);
    if (!hasChakra(this.actor)) {
      delete parts.chakra;
      if (this.tabGroups.primary === "chakra") {
        this.tabGroups.primary = this.constructor.TABS.primary.initial;
      }
    }
    return parts;
  };

  proto._preparePartContext = async function (partId, context, options) {
    const partContext = await _preparePartContext.call(this, partId, context, options);
    if (partId !== "chakra") return partContext;
    return {
      ...partContext,
      flags: this.actor.flags,
      characterLevel: characterLevel(this.actor),
      techniques: _prepareTechniques(this.actor),
    };
  };
}

function hasChakra(actor) {
  return actor.flags[MODULE_ID]?.hasChakra ?? true;
}

/** Add "Sync Techniques" to the window controls of character and NPC sheets. */
export function registerSynckitControl() {
  Hooks.on("getHeaderControlsActorSheetPF", (app, controls) => {
    if (!["character", "npc"].includes(app.actor.type)) return;
    controls.unshift({
      action: "narutoSynckit",
      icon: "fa-solid fa-kit-medical",
      label: "NarutoD20.Synckit.HeaderButton",
      visible: app.isSafeEditable,
      onClick: () => TechniqueSynckitApp.open(app.actor),
    });
  });
}
