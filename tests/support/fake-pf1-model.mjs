/**
 * The parts of Foundry and PF1e 12.1 our technique model is built on, reduced
 * to what the model relies on. The real classes are exercised in Foundry.
 */

class DataField {
  constructor(options = {}) {
    this.options = options;
  }
  /** Like Foundry: a fresh copy, and undefined for an optional field without `initial`. */
  getInitialValue(source) {
    const { initial } = this.options;
    return initial instanceof Function ? initial(source) : structuredClone(initial);
  }
}

class SchemaField extends DataField {
  constructor(schema, options) {
    super(options);
    this.fields = schema;
  }
}

class ArrayField extends DataField {
  constructor(element, options) {
    super(options);
    this.element = element;
  }
}

export const fields = {
  SchemaField,
  ArrayField,
  SetField: class extends ArrayField {},
  EmbeddedDataField: class extends DataField {
    constructor(model, options) {
      super(options);
      this.model = model;
    }
  },
  StringField: class extends DataField {},
  NumberField: class extends DataField {},
  BooleanField: class extends DataField {},
  HTMLField: class extends DataField {},
  ObjectField: class extends DataField {},
};

/** Fields PF1e's ActionItemModel defines, which start without a value. */
export const PF1_FIELDS = Object.fromEntries(
  [
    "tag",
    "subType",
    "description",
    "tags",
    "sources",
    "flags",
    "scriptCalls",
    "changes",
    "changeFlags",
    "contextNotes",
    "links",
    "config",
    "_pending",
    "showInQuickbar",
    "showInCombat",
    "notes",
    "actions",
  ].map((key) => [key, new DataField()]),
);

export const PF1_USES = new DataField();

class LinkModel {}

export class ForcedReplacement {
  constructor(value) {
    this.value = value;
  }
}

/** What PF1e turns `descriptors` into, which our Set-based code cannot read. */
class Trait {
  constructor(base) {
    this.base = base;
  }
}

/** Install the globals. Returns `{ seen, restore }`; `seen` records what PF1e's migration got. */
export function installFakePf1() {
  const originals = {};
  for (const key of ["foundry", "pf1", "game", "_del", "_replace"])
    originals[key] = globalThis[key];
  const seen = [];

  class ActionItemModel {
    static metadata = Object.freeze({ type: null, isPhysical: false });
    static defineSchema() {
      return { ...PF1_FIELDS };
    }
    static get schema() {
      return new SchemaField(this.defineSchema());
    }
    get schema() {
      return this.constructor.schema;
    }
    static migrateData(source) {
      seen.push(JSON.parse(JSON.stringify(source)));
      return source;
    }
    async _preCreate() {}
    /** Like PF1e: refuses a partial edit while conversions are unsaved. */
    async _preUpdate(changed) {
      const pending = Object.keys(this._pending ?? {}).length > 0;
      if (changed.system && pending && !(changed.system instanceof ForcedReplacement)) return false;
    }
    prepareBaseData() {
      this.flags ??= { boolean: new Set(), dictionary: {} };
      this.links ??= { children: [], supplements: [] };
      this._prepareTraits();
    }
    _prepareTraits() {
      this.descriptors = new Trait(this.descriptors);
    }
    get isActive() {
      return true;
    }
    get canUse() {
      return this.isActive;
    }
    async getDescription({ body = true } = {}) {
      return body ? "<section>body</section>" : "";
    }
    async getChatData() {
      return { properties: [{ id: "common", value: [{ text: "Standard" }] }] };
    }
  }

  globalThis._del = "DELETE";
  globalThis._replace = (value) => new ForcedReplacement(value);
  globalThis.game = { i18n: { localize: (key) => key } };
  globalThis.foundry = {
    ...originals.foundry,
    data: { fields, operators: { ForcedReplacement } },
    utils: { ...originals.foundry?.utils, randomID: (length = 16) => "x".repeat(length) },
    applications: {
      ...originals.foundry?.applications,
      instances: new Map(),
      handlebars: {
        renderTemplate: async (_path, data) => `<header>${data.chatcard === true}</header>`,
      },
    },
  };
  globalThis.pf1 = {
    models: {
      components: { LinkModel },
      item: {
        abstract: { ActionItemModel },
        factory: { resource: () => ({ uses: PF1_USES }) },
      },
    },
  };

  return {
    seen,
    ActionItemModel,
    LinkModel,
    restore() {
      for (const [key, value] of Object.entries(originals)) {
        if (value === undefined) delete globalThis[key];
        else globalThis[key] = value;
      }
    },
  };
}
