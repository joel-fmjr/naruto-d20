import { MODULE_ID } from "../core/constants.mjs";
import {
  buildLearnCheckBreakdown,
  buildChakraPoolBreakdown,
  buildChakraReserveBreakdown,
} from "../features/chakra/bonus-sources.mjs";
import { rollD20Check } from "../features/chat/d20-check.mjs";
import { buildNarutoRerollMessageData } from "../features/chat/rerolls.mjs";
import { onActorSheetPart } from "./actor-sheet-parts.mjs";

const TOOLTIP_TEMPLATE = `modules/${MODULE_ID}/templates/actor/tooltip.hbs`;

const LEARN_LABELS = {
  ckc: "NarutoD20.Skills.ckc",
  gnj: "NarutoD20.Skills.gnj",
  nin: "NarutoD20.Skills.nin",
  tai: "NarutoD20.Skills.tai",
  fui: "NarutoD20.Skills.fui",
};

/**
 * Wire roll and tooltip listeners for the .shinobi-roll buttons and
 * [data-naruto-tooltip="learn.X"] hover targets. Both share the same
 * breakdown logic (buildLearnCheckBreakdown), so a buff added to e.g.
 * `learnNin` shows the same per-source rows in both the chat card and
 * the hover popover.
 */
export function registerLearnCheckListeners() {
  onActorSheetPart("chakra", (app, $part) => {
    $part.find(".shinobi-roll").on("click", async (ev) => {
      ev.preventDefault();
      const { key, label } = ev.currentTarget.dataset;
      const breakdown = buildLearnCheckBreakdown(app.actor, key);
      if (!breakdown) return;

      await rollD20Check({
        event: ev,
        flavor: game.i18n.format("NarutoD20.ChakraTab.LearnCheckFlavor", { label }),
        parts: breakdown.parts,
        rollData: app.actor.getRollData?.() ?? {},
        speaker: ChatMessage.implementation.getSpeaker({ actor: app.actor }),
        messageData: buildNarutoRerollMessageData(app.actor, "shinobi-learn-check"),
      });
    });

    bindBreakdownTooltip($part.find("[data-naruto-tooltip^='learn.']"), (element) => {
      const key = element.dataset.narutoTooltip.split(".")[1];
      const breakdown = buildLearnCheckBreakdown(app.actor, key);
      return breakdown && { header: LEARN_LABELS[key] ?? key, sources: breakdown.sources };
    });

    for (const [selector, header, buildBreakdown] of [
      [
        "[data-naruto-tooltip='chakra.pool.max']",
        "NarutoD20.BuffTargets.ChakraPool",
        buildChakraPoolBreakdown,
      ],
      [
        "[data-naruto-tooltip='chakra.reserve.max']",
        "NarutoD20.BuffTargets.ChakraReserve",
        buildChakraReserveBreakdown,
      ],
    ]) {
      bindBreakdownTooltip($part.find(selector), () => {
        const breakdown = buildBreakdown(app.actor);
        return breakdown && { header, sources: breakdown.sources };
      });
    }
  });
}

/**
 * Show a "from sources" tooltip while the pointer is over the targets.
 * `describe` returns the header's i18n key and the source rows, or a falsy value
 * when the actor has nothing to show. The CSS classes are the ones PF1e styles
 * its own source breakdowns with.
 *
 * Listens natively because jQuery emulates `pointerenter` with `pointerover`, which
 * fires before the ancestors' own `pointerenter`. Foundry takes those for the pointer
 * leaving, and closes the tooltip half a second later.
 */
function bindBreakdownTooltip($targets, describe) {
  let hovered = null;
  for (const element of $targets) {
    element.addEventListener("pointerenter", async () => {
      const tooltip = describe(element);
      if (!tooltip) return;
      hovered = element;
      const content = await foundry.applications.handlebars.renderTemplate(TOOLTIP_TEMPLATE, {
        header: game.i18n.localize(tooltip.header),
        sources: tooltip.sources,
      });
      // The pointer may have left while the template rendered.
      if (hovered !== element) return;
      game.tooltip.activate(element, { html: content, cssClass: "pf1 source-breakdown" });
    });
    element.addEventListener("pointerleave", () => {
      hovered = null;
      game.tooltip.deactivate();
    });
  }
}
