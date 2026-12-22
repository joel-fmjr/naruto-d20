/**
 * Naruto D20 — Technique Item Sheet
 *
 * PF1e's sheet for items with actions. PF1e provides the actions, description,
 * changes, links, script calls and flags; this adds what makes the item a
 * technique: its header and sidebar, details, prerequisites and automation.
 */

import { MODULE_ID } from "../../core/constants.mjs";
import { attemptLearnTechnique } from "./learn.mjs";
import { attemptMasterTechnique } from "./master.mjs";
import { buildAutomationChoices, buildTechniqueContext } from "./sheet-context.mjs";
import {
  applyPresetToForm,
  PRESET_FIELD,
  processTechniqueFormData,
  readDamageRows,
} from "./sheet-form.mjs";
import { performTechnique } from "./use.mjs";
import {
  buildDamageTypeVisualData,
  damagePartRowsFromForm,
  setDamagePartTypesAt,
} from "./weapon-attack-sheet.mjs";

const TEMPLATES = `modules/${MODULE_ID}/templates/item/technique-sheet`;
const PF1_ITEMS = "systems/pf1/templates/items";

const RESET_TRAINING = {
  progress: 0,
  attemptsUsed: 0,
  failureInsight: 0,
  trainingBlocks: 0,
  chakraSpent: 0,
  lastTrainingAt: 0,
  actionPointBonus: 0,
};

/** Build the sheet class. PF1e's base class only exists once Foundry is starting. */
export function createTechniqueItemSheet() {
  const { ActionItemSheetPF } = pf1.applications.item.abstract;

  class TechniqueItemSheet extends ActionItemSheetPF {
    static DEFAULT_OPTIONS = {
      classes: ["naruto-d20-technique-sheet"],
      window: { icon: "fa-solid fa-scroll" },
      actions: {
        useAction: onUseAction,
        learnTechnique: onLearnTechnique,
        masterTechnique: onMasterTechnique,
        resetLearning: onResetLearning,
        resetMastery: onResetMastery,
        addDamagePart: onAddDamagePart,
        deleteDamagePart: onDeleteDamagePart,
        editDamageTypes: onEditDamageTypes,
      },
    };

    static PARTS = {
      ...super.PARTS,
      header: {
        template: `${TEMPLATES}/header.hbs`,
        templates: [...super.PARTS.header.templates, `${PF1_ITEMS}/parts/item-summary.hbs`],
      },
      sidebar: {
        template: `${TEMPLATES}/sidebar.hbs`,
        templates: [...super.PARTS.sidebar.templates],
        scrollable: [".sidebar"],
      },
      description: {
        ...super.PARTS.description,
        template: `${PF1_ITEMS}/tabs/spell-description.hbs`,
        templates: [`${PF1_ITEMS}/parts/item-instructions.hbs`],
      },
      details: {
        template: `${TEMPLATES}/details.hbs`,
        templates: [
          `${PF1_ITEMS}/parts/item-actions.hbs`,
          `${PF1_ITEMS}/parts/item-action-summary.hbs`,
          `${PF1_ITEMS}/parts/item-notes.hbs`,
          `${PF1_ITEMS}/parts/item-tags.hbs`,
          `${PF1_ITEMS}/parts/item-tag.hbs`,
        ],
        scrollable: [""],
      },
      automation: {
        template: `${TEMPLATES}/automation.hbs`,
        templates: [
          `${TEMPLATES}/weapon-attack.hbs`,
          `${TEMPLATES}/damage-parts.hbs`,
          `${TEMPLATES}/damage-part.hbs`,
          "systems/pf1/templates/internal/damage-type-visual.hbs",
        ],
        scrollable: [""],
      },
    };

    static TABS = {
      ...super.TABS,
      primary: {
        ...super.TABS.primary,
        tabs: [...super.TABS.primary.tabs, { id: "automation", label: "NarutoD20.Automation.Tab" }],
      },
      links: {
        ...super.TABS.links,
        tabs: [
          { id: "prerequisites", label: "NarutoD20.Links.Prerequisites.Label" },
          ...super.TABS.links.tabs,
        ],
      },
    };

    _getTabsConfig(group) {
      const config = super._getTabsConfig(group);
      if (group === "links") config.initial = "prerequisites";
      return config;
    }

    /**
     * PF1e locks a sheet whose item has unsaved conversions, because it would
     * refuse the edit. The technique model saves them along with the first edit.
     */
    get isFragile() {
      return false;
    }

    /** PF1e's migration skips module items, and its card needs an actor the user owns. */
    _getHeaderControls() {
      const { actor } = this.item;
      const hidden = new Set(["migrate"]);
      if (!actor) hidden.add("use");
      if (actor && !actor.isOwner) hidden.add("card");
      return super._getHeaderControls().filter(({ action }) => !hidden.has(action));
    }

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      Object.assign(context.choices, buildAutomationChoices(this.item.system));
      return Object.assign(context, buildTechniqueContext(this.item));
    }

    _prepareLinksContext(context, options) {
      super._prepareLinksContext(context, options);
      context.links.list.unshift(buildPrerequisiteLinks(this.item, context.tabs?.links));
    }

    async _renderHTML(context, options) {
      const parts = await super._renderHTML(context, options);
      if (parts.details) addActionControls(parts.details, context.actionRows);
      if (parts.changes) await addActiveBox(parts.changes, context);
      return parts;
    }

    _onChangeForm(formConfig, event) {
      const { name, form, value } = event.target;
      if (name === PRESET_FIELD) applyPresetToForm(form, value);
      return super._onChangeForm(formConfig, event);
    }

    _processFormData(event, form, formData) {
      processTechniqueFormData(formData.object, this.item, { isGM: game.user.isGM });
      return super._processFormData(event, form, formData);
    }

    /** PF1e only knows its own link types. */
    async _onDropLink(event, data) {
      const type = event.target.closest("[data-tab]").dataset.tab;
      if (type !== "prerequisites") return super._onDropLink(event, data);

      const doc = await fromUuid(data.uuid);
      if (!(doc instanceof Item)) {
        ui.notifications.warn(game.i18n.localize("NarutoD20.Links.OnlyItems"));
        return;
      }
      const rows = this.item.system._source.links?.prerequisites ?? [];
      if (doc.uuid === this.item.uuid || rows.some(({ uuid }) => uuid === doc.uuid)) return;

      const { uuid, name, img } = doc;
      const row = { _id: foundry.utils.randomID(8), uuid, name, img };
      await this.item.update({ "system.links.prerequisites": [...rows, row] });
    }
  }

  return TechniqueItemSheet;
}

/** The prerequisites as another of PF1e's link lists, with the mastery as its column. */
function buildPrerequisiteLinks(item, tabs) {
  const rows = item.system.links?.prerequisites ?? [];
  return {
    id: "prerequisites",
    label: game.i18n.localize("NarutoD20.Links.Prerequisites.Label"),
    help: game.i18n.localize("NarutoD20.Links.Prerequisites.Hint"),
    cssClass: tabs?.prerequisites?.cssClass,
    canDeleteLink: true,
    fields: {
      minimumMastery: {
        type: "number",
        number: { min: 0, step: 1 },
        label: game.i18n.localize("NarutoD20.Links.Prerequisites.Mastery"),
        tooltip: game.i18n.localize("NarutoD20.Links.Prerequisites.MasteryHint"),
      },
    },
    items: rows.map(({ uuid, name, img, minimumMastery }, index) => ({
      index,
      uuid,
      name: name || uuid,
      img: img || "icons/svg/item-bag.svg",
      minimumMastery: minimumMastery ?? 0,
    })),
  };
}

/** PF1e's changes tab does not say that ours only apply while the technique is active. */
async function addActiveBox(changes, context) {
  const { renderTemplate } = foundry.applications.handlebars;
  changes.insertAdjacentHTML(
    "afterbegin",
    await renderTemplate(`${TEMPLATES}/active.hbs`, context),
  );
}

/** PF1e's action list has no room for these, so they join it before it is shown. */
function addActionControls(details, { canUse, performHint, weaponAttack }) {
  const title = details.querySelector(".actions .item-list-header .item-name h3");
  const hint = document.createElement("span");
  hint.className = "perform-hint";
  hint.textContent = performHint;
  title?.after(hint);

  for (const row of details.querySelectorAll(".item[data-action-id]")) {
    if (weaponAttack.enabled) {
      const summary = document.createElement("span");
      summary.className = "tag weapon-attack-summary";
      summary.textContent = weaponAttack.label;
      summary.dataset.tooltipText = weaponAttack.label;
      row.querySelector(".item-name h4").after(summary);
    }
    const use = document.createElement("a");
    use.className = `use-action${canUse ? "" : " disabled"}`;
    use.dataset.action = "useAction";
    use.dataset.tooltip = "NarutoD20.Common.Use";
    use.innerHTML = '<i class="fa-solid fa-dice-d20 fa-fw" inert></i>';
    row.querySelector(".action-controls").prepend(use);
  }
}

// ── Click handlers. Foundry calls them with the sheet as `this`. ──

async function onUseAction(event, target) {
  if (target.classList.contains("disabled")) return;
  const { actionId } = target.closest("[data-action-id]").dataset;
  await performTechnique(this.item, actionId, event);
}

async function onLearnTechnique() {
  await attemptLearnTechnique(this.item);
}

async function onMasterTechnique() {
  await attemptMasterTechnique(this.item);
}

async function onResetLearning() {
  await this.item.update({ system: { learning: { learned: false, ...RESET_TRAINING } } });
}

async function onResetMastery() {
  await this.item.update({ system: { masteryLearning: { ...RESET_TRAINING } } });
}

/** A new row is only on screen until it has something to save. */
async function onAddDamagePart(_event, target) {
  const block = target.closest("[data-damage-list]");
  const list = block.dataset.damageList;
  const row = await foundry.applications.handlebars.renderTemplate(`${TEMPLATES}/damage-part.hbs`, {
    list,
    index: readDamageRows(this.form, list).length,
    part: { formula: "", typesText: "", damage: buildDamageTypeVisualData([]) },
    editable: true,
  });
  const rows = block.querySelector(".damage-parts");
  rows.insertAdjacentHTML("beforeend", row);
  rows.lastElementChild.querySelector(".damage-formula").focus();
}

async function onDeleteDamagePart(_event, target) {
  target.closest("[data-index]").remove();
  await this.submit();
}

async function onEditDamageTypes(_event, target) {
  const { damageList: list } = target.closest("[data-damage-list]").dataset;
  const index = Number(target.closest("[data-index]").dataset.index);
  const path = `system.weaponAttack.${list}`;
  const { types } = readDamageRows(this.form, list)[index];
  const selector = new pf1.applications.DamageTypeSelector(
    this.item,
    `${path}.${index}.types`,
    new Set(types),
    {
      updateCallback: async (chosen) => {
        // Read again: formulas may have changed while the selector was open.
        const rows = this.form
          ? readDamageRows(this.form, list)
          : this.item.system.weaponAttack[list];
        const next = damagePartRowsFromForm(setDamagePartTypesAt(rows, index, chosen));
        await this.item.update({ [path]: next });
      },
    },
  );
  await selector.render({ force: true });
}
