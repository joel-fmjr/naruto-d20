/**
 * What the technique sheet inherits from Foundry 14 and PF1e 12.1, reduced to the
 * parts it overrides or relies on. When PF1e's source is next to this module, the
 * tests also run against its real classes, so this copy cannot drift unnoticed.
 */
import { existsSync } from "node:fs";

const ABSTRACT = new URL(
  "../../../foundryvtt-pathfinder1-v12.1/module/applications/item/abstract/action-item-sheet.mjs",
  import.meta.url,
);
export const hasPf1Source = existsSync(ABSTRACT);

const isObject = (value) => value?.constructor === Object;

export function mergeObject(target, changes) {
  for (const [key, value] of Object.entries(changes)) {
    if (isObject(value) && isObject(target[key])) mergeObject(target[key], value);
    else target[key] = value;
  }
  return target;
}

export function expandObject(flat) {
  const expanded = {};
  for (const [path, value] of Object.entries(flat)) {
    const keys = path.split(".");
    const last = keys.pop();
    keys.reduce((node, key) => (node[key] ??= {}), expanded)[last] = value;
  }
  return expanded;
}

/** Foundry's DocumentSheetV2 with its Handlebars mixin. */
class ItemSheetV2 {
  static DEFAULT_OPTIONS = {};
  static PARTS = {};
  static TABS = {};
  tabGroups = {};

  constructor({ document, editable = true }) {
    this.document = document;
    this.isEditable = editable;
  }
  get item() {
    return this.document;
  }
  get actor() {
    return this.document.actor;
  }
  _getTabsConfig(group) {
    return this.constructor.TABS[group] ?? null;
  }
  _getHeaderControls() {
    return this.controls.slice();
  }
  _onChangeForm(_config, event) {
    this.submitted = event;
  }
  _processFormData(_event, _form, formData) {
    return expandObject(formData.object);
  }
  /** Tests set `drawn` to the elements this render produces, by part id. */
  async _renderHTML() {
    return this.drawn;
  }
}

/** The behaviour of PF1e's ItemSheetPF and ActionItemSheetPF that our sheet builds on. */
class ActionItemSheetPF extends ItemSheetV2 {
  static PARTS = {
    main: { root: true },
    header: { templates: [] },
    sidebar: { templates: [] },
    description: {},
    changes: {},
    links: {},
    advanced: {},
  };
  static TABS = {
    primary: {
      tabs: ["description", "details", "changes", "links", "advanced"].map((id) => ({ id })),
    },
    links: { tabs: [{ id: "supplements" }, { id: "children" }] },
  };
  get isFragile() {
    return Object.keys(this.item.system._pending ?? {}).length > 0;
  }
  get isSafeEditable() {
    return this.isEditable && !this.isFragile;
  }
  _getTabsConfig(group) {
    const base = super._getTabsConfig(group);
    const config = { ...base, tabs: [...base.tabs] };
    config.initial = group === "links" ? "supplements" : "description";
    if (group === "links" && !this.actor) config.tabs.pop();
    return config;
  }
  _prepareLinksContext(context) {
    context.links = { list: [{ id: "children" }, { id: "supplements" }] };
  }
  async _onDropLink(_event, data) {
    this.pf1Drop = data;
  }
  _processFormData(event, form, formData) {
    const data = super._processFormData(event, form, formData);
    for (const [type, rows] of Object.entries(data.system.links ?? {})) {
      const links = structuredClone(this.item.system._source.links?.[type] ?? []);
      for (const [index, row] of Object.entries(rows)) {
        links[index] = mergeObject(links[index] ?? {}, row);
      }
      data.system.links[type] = links;
    }
    return data;
  }
}

/** Install the globals our sheet reads, and return the PF1e base classes to test it on. */
export async function installItemSheets() {
  globalThis.Item = class Item {};
  globalThis.game = {
    user: { isGM: true },
    i18n: { localize: (key) => key, format: (key) => key },
  };
  globalThis.ui = { notifications: { warn: (key) => ui.warnings.push(key) }, warnings: [] };
  globalThis.foundry = {
    applications: {
      api: { HandlebarsApplicationMixin: (Base) => Base },
      sheets: { ItemSheetV2 },
      handlebars: { renderTemplate: async () => "" },
    },
    utils: {
      mergeObject,
      expandObject,
      deepClone: (value) => structuredClone(value),
      isEmpty: (value) => !Object.keys(value ?? {}).length,
      randomID: (length = 16) => "n".repeat(length),
    },
  };
  globalThis.pf1 = { const: { chargeSharingItems: new Set() } };
  const bases = { "a copy of PF1e's sheet": ActionItemSheetPF };
  if (hasPf1Source) bases["PF1e 12.1's own sheet"] = (await import(ABSTRACT)).ActionItemSheetPF;
  return bases;
}
