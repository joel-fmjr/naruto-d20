import { MODULE_ID } from "../core/constants.mjs";
import { wealthDcPath } from "../core/flag-paths.mjs";
import { addToItemSheetPart } from "./item-sheet-parts.mjs";

const TEMPLATE = `modules/${MODULE_ID}/templates/item/wealth-dc-config.hbs`;

/**
 * Inject a "Wealth DC" field into PF1e item sheets for physical/purchasable
 * item types. narutod20 is modern-d20-based: items don't carry a specific
 * gp price, just a DC to roll/compare against the actor's Wealth hero stat.
 */
export function registerWealthDcConfig() {
  // Every physical item sheet, and only those, inherits from here.
  const { PhysicalItemSheetPF } = pf1.applications.item.abstract;
  addToItemSheetPart(PhysicalItemSheetPF, "sidebar", addWealthDc);
}

async function addWealthDc(item, sidebar, { editable }) {
  // Direct child: a container's Contents tab has a <header> of its own.
  const anchor = sidebar.querySelector(":scope > header");
  if (!anchor) return;

  const rendered = await foundry.applications.handlebars.renderTemplate(TEMPLATE, {
    flagPath: wealthDcPath,
    value: foundry.utils.getProperty(item, wealthDcPath) ?? "",
    editable,
  });

  anchor.insertAdjacentHTML("afterend", rendered);
}
