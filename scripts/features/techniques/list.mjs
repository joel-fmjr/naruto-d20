import { MAIN_DISCIPLINES, TECHNIQUE_ITEM_TYPE } from "../../core/constants.mjs";
import { normalizeActionIds } from "./action-ids.mjs";
import { attemptLearnTechnique } from "./learn.mjs";
import { performTechnique } from "./use.mjs";
import { askDialog } from "../../ui/dialogs.mjs";
import { onActorSheetPart } from "../../ui/actor-sheet-parts.mjs";
import { resolveDroppedItem } from "../../utils/drag-drop.mjs";
import { TechniqueCompendiumBrowser } from "./browser.mjs";

/**
 * Wire the technique list inside the Chakra tab: discipline filter chips,
 * drop zone (accept techniques from sidebar/compendium), and the per-row
 * open/use/delete buttons. PF1e itself expands the rows and reopens them after
 * a re-render, from the template's `toggleItemSummary` action and `data-list`.
 */
export function registerTechniqueListListeners() {
  onActorSheetPart("chakra", (app, chakraTab, { editable }) => {
    registerFilterListeners(app, chakraTab);
    registerSearchListeners(app, chakraTab);
    if (editable) registerDropListeners(chakraTab, app.actor);
    registerCreateDuplicateDeleteListeners(chakraTab, app.actor);
    registerUseLearnOpenListeners(chakraTab, app.actor);
    registerBrowserListeners(chakraTab);
    registerEmpathyLearnListener(chakraTab, app.actor);
  });
}

function registerSearchListeners(app, chakraTab) {
  const input = chakraTab.find(".technique-search-input");
  // Restore the search text saved on the sheet instance before re-filtering, so
  // a re-render (e.g. after using a technique) keeps the active query.
  const stored = app._narutoTechniqueSearch ?? "";
  if (stored) input.val(stored);
  input.on("input", function () {
    app._narutoTechniqueSearch = this.value;
    updateSearchResults(chakraTab, this.value);
  });
  updateSearchResults(chakraTab, input.val() ?? "");
}

function registerFilterListeners(app, chakraTab) {
  const groups = chakraTab.find(".technique-disc-group");

  // Re-apply the discipline filter saved on the sheet instance so a re-render
  // doesn't snap the list back to "All".
  const active = app._narutoTechniqueFilter ?? "all";
  chakraTab.find(".technique-filter").removeClass("active");
  chakraTab.find(`.technique-filter[data-disc="${active}"]`).addClass("active");
  groups.hide();
  groups.filter(`[data-disc="${active}"]`).show();

  chakraTab.find(".technique-filter").on("click", function () {
    const disc = this.dataset.disc;
    app._narutoTechniqueFilter = disc;
    chakraTab.find(".technique-filter").removeClass("active");
    $(this).addClass("active");
    groups.hide();
    groups.filter(`[data-disc="${disc}"]`).show();
  });
}

function updateSearchResults(chakraTab, value) {
  const term = String(value ?? "")
    .trim()
    .toLocaleLowerCase();

  chakraTab.find(".technique-row").each((_, row) => {
    const name = row.querySelector(".item-name h4")?.textContent?.trim().toLocaleLowerCase() ?? "";
    row.classList.toggle("search-hidden", Boolean(term) && !name.includes(term));
  });

  chakraTab.find(".technique-list").each((_, list) => {
    const visibleRows = list.querySelectorAll(".technique-row:not(.search-hidden)").length;
    list.classList.toggle("search-empty", visibleRows === 0);
  });
}

function registerDropListeners(chakraTab, actor) {
  chakraTab
    .find(".techniques-body")
    .on("dragover", (ev) => ev.preventDefault())
    .on("drop", async (ev) => {
      ev.preventDefault();
      // Stop the event reaching the sheet's own drop handler (bound on the
      // window element), which would add a second copy.
      ev.stopPropagation();
      const srcItem = await resolveDroppedItem(ev.originalEvent, { type: TECHNIQUE_ITEM_TYPE });
      if (!srcItem) {
        ui.notifications.warn(game.i18n.localize("NarutoD20.Notifications.OnlyTechniqueDrop"));
        return;
      }
      if (srcItem.parent === actor) return; // already owned
      const itemData = srcItem.toObject();
      normalizeTechniqueActionData(itemData);
      await actor.createEmbeddedDocuments("Item", [itemData]);
    });
}

function registerCreateDuplicateDeleteListeners(chakraTab, actor) {
  chakraTab.find(".technique-create").on("click", async (ev) => {
    ev.preventDefault();
    const [item] = await actor.createEmbeddedDocuments("Item", [
      buildNewTechniqueData(ev.currentTarget.dataset),
    ]);
    item?.sheet?.render(true);
  });

  chakraTab.find(".shinobi-technique-delete").on("click", async (ev) => {
    ev.preventDefault();
    const item = getTechniqueRowItem(actor, ev.currentTarget);
    if (!item) return;
    const name = foundry.utils.escapeHTML(item.name);
    const ok = await askDialog({
      title: game.i18n.localize("NarutoD20.App.RemoveTechnique"),
      content: `<p>${game.i18n.format("NarutoD20.App.RemoveTechniqueConfirm", { name })}</p>`,
      buttons: [
        {
          action: "yes",
          icon: "fa-solid fa-check",
          label: "COMMON.Yes",
          default: true,
          value: true,
        },
        { action: "no", icon: "fa-solid fa-xmark", label: "COMMON.No", value: false },
      ],
    });
    if (ok) await item.delete();
  });

  chakraTab.find(".shinobi-technique-duplicate").on("click", async (ev) => {
    ev.preventDefault();
    const item = getTechniqueRowItem(actor, ev.currentTarget);
    if (!item) return;
    const itemData = item.toObject();
    itemData.name = `${itemData.name} (Copy)`;
    normalizeTechniqueActionData(itemData);
    await actor.createEmbeddedDocuments("Item", [itemData]);
  });
}

function registerUseLearnOpenListeners(chakraTab, actor) {
  chakraTab.find(".shinobi-technique-open").on("click", (ev) => {
    ev.preventDefault();
    getTechniqueRowItem(actor, ev.currentTarget)?.sheet?.render(true);
  });

  chakraTab.find(".shinobi-technique-use").on("click", async (ev) => {
    ev.preventDefault();
    if (ev.currentTarget.classList.contains("disabled")) return;
    const item = getTechniqueRowItem(actor, ev.currentTarget);
    if (!item) return;
    const firstAction = Array.from(item.actions ?? [])[0];
    if (!firstAction) {
      ui.notifications.warn(
        game.i18n.format("NarutoD20.Notifications.NoActionsConfigured", { name: item.name }),
      );
      return;
    }
    await performTechnique(item, firstAction.id, ev);
  });

  chakraTab.find(".shinobi-technique-learn").on("click", async (ev) => {
    ev.preventDefault();
    const item = getTechniqueRowItem(actor, ev.currentTarget);
    if (item) await attemptLearnTechnique(item);
  });
}

function registerBrowserListeners(chakraTab) {
  chakraTab.find(".technique-browse").on("click", (ev) => {
    ev.preventDefault();
    const rank = ev.currentTarget.dataset.rank;
    new TechniqueCompendiumBrowser({ rank }).render(true);
  });
}

function registerEmpathyLearnListener(chakraTab, actor) {
  chakraTab.find(".empathy-learn-open").on("click", (ev) => {
    ev.preventDefault();
    new TechniqueCompendiumBrowser({ empathyMode: true, actor }).render(true);
  });
}

function getTechniqueRowItem(actor, element) {
  const id = element.closest(".technique-row")?.dataset.itemId;
  return actor.items.get(id);
}

function buildNewTechniqueData(dataset) {
  const rank = Number(dataset.rank) || 1;
  const system = { rank };
  if (dataset.disc && MAIN_DISCIPLINES.includes(dataset.disc)) system.discipline = dataset.disc;
  return {
    type: TECHNIQUE_ITEM_TYPE,
    name: "New Technique",
    system,
  };
}

function normalizeTechniqueActionData(itemData) {
  const { actions, changed } = normalizeActionIds(itemData.system?.actions);
  if (changed) itemData.system.actions = actions;
}
