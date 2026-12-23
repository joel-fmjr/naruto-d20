/**
 * Building blocks of our compendium browsers, which extend PF1e's. They are
 * factories because `pf1` does not exist yet when this file loads.
 */

const localize = (key) => game.i18n.localize(key);

/**
 * A checkbox filter with a fixed list of choices, in the order given.
 *
 * @param {object} config
 * @param {string} config.id
 * @param {string} config.type - Item type the filter applies to
 * @param {string} config.label - Localization key
 * @param {string} config.field - Index field compared with the choices
 * @param {() => Record<string, string>} config.choices - Localized labels by key
 */
export function createChoiceFilter({ id, type, label, field, choices }) {
  const { CheckboxFilter } = pf1.applications.compendiumBrowser.filters;
  return class extends CheckboxFilter {
    static id = id;
    static type = type;
    static label = label;
    static indexField = field;

    prepareChoices() {
      this.choices = toChoices(choices());
    }

    // Choice keys are strings, also for numeric fields such as the rank.
    _getIndexValue(entry) {
      const value = super._getIndexValue(entry);
      return value == null ? value : String(value);
    }
  };
}

/**
 * A checkbox filter whose choices are boolean `system` fields. An entry matches
 * when any chosen field is true; the user can switch it to all of them.
 */
export function createFlagFilter({ id, type, label, choices }) {
  const { CheckboxFilter } = pf1.applications.compendiumBrowser.filters;
  const keys = Object.keys(choices);
  return class extends CheckboxFilter {
    static id = id;
    static type = type;
    static label = label;
    static auxFields = keys.map((key) => `system.${key}`);
    static booleanOperator = "OR";

    prepareChoices() {
      this.choices = toChoices(
        Object.fromEntries(keys.map((key) => [key, localize(choices[key])])),
      );
    }

    _getIndexValue(entry) {
      return keys.filter((key) => entry.system?.[key]);
    }
  };
}

function toChoices(labels) {
  return new foundry.utils.Collection(
    Object.entries(labels).map(([key, label]) => [key, { key, label }]),
  );
}

/**
 * PF1e's compendium browser, limited to one pack of this module.
 *
 * @param {object} config
 * @param {string} config.packId
 * @param {string} config.titleKey
 * @param {string} config.expanded - Filter that starts expanded
 * @param {string[]} [config.indexFields] - Fields to index besides the filters' own
 */
export function createPackBrowser({ packId, titleKey, expanded, indexFields = [] }) {
  return class extends pf1.applications.compendiumBrowser.CompendiumBrowser {
    static DEFAULT_OPTIONS = { classes: ["naruto-compendium-browser"] };
    static typeName = titleKey;

    constructor(options) {
      super(options);
      this.expandedFilters.add(expanded);
    }

    get title() {
      return localize(titleKey);
    }

    isPackIncluded(pack) {
      return pack.collection === packId;
    }

    *generateWorldIndex() {}

    _getAdditionalIndexFields(fields) {
      super._getAdditionalIndexFields(fields);
      fields.push(...indexFields);
    }

    // Without `isFirstRender`, PF1e does not add the world's default sources, a
    // filter these browsers lack.
    _applyFilterOptions({ filters }) {
      super._applyFilterOptions({ filters });
    }

    /** Open the window with an empty search and only `filters` active. */
    async openWith(filters = {}) {
      this._query = "";
      // Only the first render draws the search box.
      const search = this.element?.querySelector('input[name="filter"]');
      if (search) search.value = "";
      for (const filter of this.filters) filter.reset();
      this.expandedFilters.clear();
      this.expandedFilters.add(expanded);
      return this.render({ force: true, filters });
    }
  };
}

/** Whether the pack exists; warns the user when it does not. */
export function checkPack(packId, missingKey) {
  if (game.packs.get(packId)) return true;
  ui.notifications.warn(localize(missingKey));
  return false;
}
