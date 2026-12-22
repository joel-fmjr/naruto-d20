import { MODULE_ID } from "../../core/constants.mjs";
import { actionPointsPath, hasChakraPath } from "../../core/flag-paths.mjs";

/**
 * Put Hero Statistics (Action Points / Reputation / Wealth) on the Summary tab.
 *
 * Added while the part is drawn, not in a render hook: Foundry gives focus back to
 * the field being edited before that hook runs, and the field must already exist.
 * A failure is logged and leaves PF1e's sheet as it was.
 */
export function registerSummaryStats() {
  // The character, NPC and NPC Lite sheets, and only they, inherit from here.
  const proto = pf1.applications.actor.abstract.BaseCharacterSheetPF.prototype;
  const { _renderHTML } = proto;

  proto._renderHTML = async function (context, options) {
    const rendered = await _renderHTML.call(this, context, options);
    if (rendered.summary) {
      try {
        await addSummaryStats(this.actor, $(rendered.summary), context);
      } catch (error) {
        console.error(`${MODULE_ID} | could not add to the summary of ${this.actor.name}`, error);
      }
    }
    return rendered;
  };
}

async function addSummaryStats(actor, $summary, { editable }) {
  const html = await foundry.applications.handlebars.renderTemplate(
    `modules/${MODULE_ID}/templates/actor/summary-stats.hbs`,
    { flags: actor.flags, editable },
  );
  const $block = $(html);
  $block.find(".naruto-action-point-roll").on("click", async (event) => {
    event.preventDefault();
    await rollActionPoint(actor);
  });

  // NPC Lite has no Quick Actions.
  const $quickActions = $summary.find(".quick-actions");
  if ($quickActions.length) $block.insertBefore($quickActions);
  else $summary.prepend($block);
}

/** Add the Has Chakra toggle to PF1e's character settings window, whose form saves it. */
export function registerActorSettings() {
  Hooks.on("renderCharacterSettingsPF", (app) => {
    const hasChakra = app.actor.flags[MODULE_ID]?.hasChakra ?? true;
    const header = game.i18n.localize("NarutoD20.ActorSettings.Header");
    const label = game.i18n.localize("NarutoD20.ActorSettings.HasChakra.Label");
    const hint = game.i18n.localize("NarutoD20.ActorSettings.HasChakra.Hint");
    const attributes = `${hasChakra ? " checked" : ""}${app.isEditable ? "" : " disabled"}`;

    app.parts.main.insertAdjacentHTML(
      "beforeend",
      `<fieldset class="naruto-d20-actor-settings">
        <legend>${header}</legend>
        <div class="form-group stacked">
          <label class="checkbox" title="${hint}">
            <input type="checkbox" name="${hasChakraPath}"${attributes}>
            ${label}
          </label>
        </div>
      </fieldset>`,
    );
  });
}

async function rollActionPoint(actor) {
  const current = Number(foundry.utils.getProperty(actor, actionPointsPath) ?? 0);
  if (!Number.isFinite(current) || current <= 0) {
    ui.notifications.warn(
      game.i18n.format("NarutoD20.Notifications.NoActionPoints", { actor: actor.name }),
    );
    return;
  }

  const remaining = current - 1;
  await actor.update({ [actionPointsPath]: remaining });

  const roll = new Roll("1d6");
  await roll.evaluate();
  await roll.toMessage({
    speaker: ChatMessage.implementation.getSpeaker({ actor }),
    flavor: game.i18n.format("NarutoD20.Cards.ActionPointFlavor", {
      from: current,
      to: remaining,
    }),
  });
}
