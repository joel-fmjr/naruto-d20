/**
 * PF1e 12.1's actor sheet classes, reduced to how they share PARTS and TABS and
 * to the render methods our tab hooks into. The real sheets are checked in Foundry.
 */
export function createFakeSheets() {
  class ActorSheetPF {
    static PARTS = {};
    static TABS = {};
    tabGroups = {};
    parts = {};

    constructor(actor) {
      this.actor = actor;
    }
    get limited() {
      return this.actor.limited ?? false;
    }
    _getTabsConfig(group) {
      const config = this.constructor.TABS[group];
      return config && { ...config, tabs: [...config.tabs] };
    }
    _configureRenderParts() {
      return structuredClone(this.constructor.PARTS);
    }
    async _preparePartContext(partId, context) {
      context.partId = partId;
      return context;
    }
    /** Tests set `drawn` to the elements this render produces, by part id. */
    async _renderHTML(_context, { parts }) {
      return Object.fromEntries(parts.map((id) => [id, this.drawn[id]]));
    }
    /** Foundry restores focus in here, so only what `result` already holds can get it. */
    _replaceHTML(result) {
      Object.assign(this.parts, result);
    }
  }

  class BaseCharacterSheetPF extends ActorSheetPF {
    static PARTS = { main: { root: true }, summary: {}, notes: {} };
    static TABS = {
      primary: { initial: "summary", tabs: [{ id: "summary" }, { id: "notes" }] },
      skills: { tabs: [] },
    };
    _configureRenderParts(options) {
      return this.limited ? { limited: {} } : super._configureRenderParts(options);
    }
  }
  class CharacterSheetPF extends BaseCharacterSheetPF {
    static PARTS = { ...super.PARTS };
  }
  class NPCSheetPF extends BaseCharacterSheetPF {
    static PARTS = { ...super.PARTS };
  }
  class NPCLiteSheetPF extends NPCSheetPF {
    static PARTS = { main: { root: true }, header: {}, summary: {}, notes: {} };
    static TABS = { primary: { initial: "summary", tabs: [{ id: "summary" }, { id: "notes" }] } };
  }
  class LootSheetPF extends ActorSheetPF {
    static PARTS = { main: { root: true }, inventory: {} };
    static TABS = { primary: { initial: "inventory", tabs: [{ id: "inventory" }] } };
  }
  class VehicleSheetPF extends ActorSheetPF {
    static PARTS = { main: { root: true }, summary: {} };
    static TABS = { primary: { initial: "summary", tabs: [{ id: "summary" }] } };
  }

  return {
    CharacterSheetPF,
    NPCSheetPF,
    NPCLiteSheetPF,
    LootSheetPF,
    VehicleSheetPF,
    abstract: { ActorSheetPF, BaseCharacterSheetPF },
  };
}
