/**
 * PF1e 12.1's compendium browser, reduced to what our subclasses build on.
 * Copied from module/applications/compendium-browser; the real one is checked in
 * Foundry.
 */
class Collection extends Map {
  [Symbol.iterator]() {
    return this.values();
  }
  filter(fn) {
    return [...this.values()].filter(fn);
  }
}

class CheckboxFilter {
  static types = [];
  static indexField = "";
  choices = null;
  booleanOperator = this.constructor.booleanOperator ?? false;
  constructor(browser) {
    this.compendiumBrowser = browser;
    this.id = this.constructor.id;
  }
  _getIndexValue(entry) {
    return this.constructor.indexField.split(".").reduce((node, key) => node?.[key], entry);
  }
  reset() {
    for (const choice of this.choices ?? []) choice.active = false;
  }
  applyFilter(entry) {
    const active = this.choices.filter((choice) => choice.active);
    if (!active.length) return true;
    if (this.constructor.type && this.constructor.type !== entry.type) return false;
    const value = this._getIndexValue(entry);
    if (Array.isArray(value)) {
      const test = this.booleanOperator === "OR" ? "some" : "every";
      return active[test]((choice) => value.includes(choice.key));
    }
    return active.some((choice) => value === choice.key);
  }
}

class FeatTypeFilter extends CheckboxFilter {
  static id = "featType";
  static type = "feat";
  static indexField = "system.subType";
  prepareChoices() {
    this.choices = new Collection(
      Object.entries(pf1.config.featTypes).map(([key, label]) => [key, { key, label }]),
    );
  }
}

class CompendiumBrowser {
  static sortOrders = { name: { property: "name", label: "PF1.Name" } };
  static filterClasses = [];
  static _mapEntry(entry) {
    return { ...structuredClone(entry), details: [] };
  }
  filters = new Collection();
  expandedFilters = new Set();
  _query = "";
  rendered = false;
  renders = [];
  opened = [];
  constructor(options = {}) {
    this.options = options;
    for (const cls of this.constructor.filterClasses) this.filters.set(cls.id, new cls(this));
    this.packs = [...game.packs.values()].filter((pack) => this.isPackIncluded(pack));
  }
  _getAdditionalIndexFields(fields) {
    fields.push("flags.pf1.cache");
    // PF1e adds the index fields when it builds each filter; the result is the same.
    for (const { constructor } of this.filters) {
      fields.push(constructor.indexField, ...(constructor.auxFields ?? []));
    }
  }
  _applyFilterOptions(options) {
    if (options.isFirstRender && !options.filters?.source) {
      options.filters = { ...options.filters, source: ["world default"] };
    }
    for (const [id, keys] of Object.entries(options.filters ?? {})) {
      const filter = this.filters.get(id);
      if (!filter) throw new Error(`Filter "${id}" not found.`);
      for (const [key, choice] of filter.choices.entries()) choice.active = keys.includes(key);
    }
  }
  async _onClickEntry(event) {
    this.opened.push(event.target.closest(".directory-item").dataset.uuid);
  }
  async render(options = {}) {
    for (const filter of this.filters) if (!filter.choices) filter.prepareChoices();
    this._applyFilterOptions({ ...options, isFirstRender: !this.rendered });
    this.rendered = true;
    this.renders.push(options);
    return this;
  }
}

export function fakeCompendiumBrowser() {
  return {
    CompendiumBrowser,
    filters: { CheckboxFilter, feat: { FeatTypeFilter } },
  };
}
export { Collection };
