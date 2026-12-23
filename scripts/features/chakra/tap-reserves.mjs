import { MODULE_ID } from "../../core/constants.mjs";
import { chakraPoolTempPath, chakraReserveValuePath } from "../../core/flag-paths.mjs";
import { buildTapReservesBonusParts } from "./bonus-sources.mjs";
import { checkAndUpdateConditions } from "./conditions.mjs";
import { buildNarutoRerollMessageData } from "../chat/rerolls.mjs";
import { onActorSheetPart } from "../../ui/actor-sheet-parts.mjs";
import { computeTapReservesDC } from "./tap-reserves-dc.mjs";
import { openActorWindow } from "../../ui/dialogs.mjs";

const SEAL_LABEL = { none: "no seal", half: "half-seal", hand: "hand seal" };
/**
 * Custom roll dialog for Tap Reserves.
 *
 * The rule (from the homebrew):
 *   You transfer chakra from your Chakra Reserves into temporary chakra.
 *   DC = 10 + 1 per point of chakra tapped.
 *   Half-seal: DC −2.  Hand seal: DC −5.
 *   On success: reserves drop by the tapped amount; temp chakra rises by the same.
 *   Temp chakra dissipates after 1 minute per level.
 *   Move action by default; +5 DC makes it a swift action.
 *
 * The roll uses the actor's Chakra Control (ckc) learn check modifier.
 * The chat card is produced by pf1.dice.d20Roll (skipDialog:true) so it matches
 * the system's standard d20 roll format with the per-source breakdown.
 */
export class TapReservesDialog extends foundry.applications.api.HandlebarsApplicationMixin(
  foundry.applications.api.ApplicationV2,
) {
  static DEFAULT_OPTIONS = {
    tag: "form",
    classes: ["pf1-v2", "naruto-tap-reserves", "standard-form"],
    window: { title: "NarutoD20.App.TapReserves" },
    position: { width: 380, height: "auto" },
    form: { handler: TapReservesDialog.#onSubmit, closeOnSubmit: false },
  };

  static PARTS = {
    form: { template: `modules/${MODULE_ID}/templates/actor/tap-reserves-dialog.hbs` },
  };

  #rolling = false;

  constructor(actor, options = {}) {
    super(options);
    this.actor = actor;
  }

  static open(actor) {
    return openActorWindow("naruto-tap-reserves", actor, (id) => new this(actor, { id }));
  }

  /** @override */
  async _prepareContext() {
    const nData = this.actor.flags?.[MODULE_ID]?.chakra ?? {};
    const reserveAvailable = nData.reserve?.value ?? 0;

    const messageModes = { ...CONFIG.ChatMessage.modes };
    delete messageModes.ic; // PF1e offers no in-character rolls either

    return {
      reserveAvailable,
      // Pass the raw object — the template uses {{selectOptions ... localize=true}}
      // which handles localization the same way PF1's own roll-dialog.hbs does.
      messageModes,
      currentMessageMode: game.settings.get("core", "messageMode"),
    };
  }

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    // The part's inputs are new elements on every render, so nothing is bound twice.
    for (const input of this.element.querySelectorAll(
      ".tap-amount, [name='seal-type'], .tap-swift",
    )) {
      input.addEventListener("input", () => this._updateDC());
      input.addEventListener("change", () => this._updateDC());
    }
    this._updateDC();
    // Every render comes from opening the window, with its fields reset.
    this.element.querySelector(".tap-amount").focus();
  }

  /** @override */
  _attachFrameListeners() {
    super._attachFrameListeners();
    // Foundry's Escape keybinding is off while a field has the focus.
    this.element.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      this.close();
    });
  }

  // ── Private helpers ──────────────────────────────────────────────────

  _readValues() {
    const find = (selector) => this.element.querySelector(selector);
    return {
      amount: parseInt(find(".tap-amount").value) || 0,
      seal: find("[name='seal-type']:checked")?.value || "none",
      swift: find(".tap-swift").checked,
      sitBonus: find(".situational-bonus").value.trim(),
      messageMode: find(".message-mode").value || game.settings.get("core", "messageMode"),
    };
  }

  _computeDC(amount, seal, swift = false) {
    return computeTapReservesDC(amount, seal, swift);
  }

  _updateDC() {
    const { amount, seal, swift } = this._readValues();
    const dc = this._computeDC(Math.max(0, amount), seal, swift);
    this.element.querySelector(".tap-dc-value").textContent = dc;
  }

  static async #onSubmit() {
    await this._onRoll();
  }

  /** One roll at a time, and only for someone who may change the actor. */
  async _onRoll() {
    if (this.#rolling || !this.actor.isOwner) return;
    this.#rolling = true;
    try {
      await this.#tap();
    } finally {
      this.#rolling = false;
    }
  }

  async #tap() {
    const { amount, seal, swift, sitBonus, messageMode } = this._readValues();

    // ── Validation ─────────────────────────────────────────────────
    const reserveAvailable = this.actor.flags?.[MODULE_ID]?.chakra?.reserve?.value ?? 0;
    if (amount < 1) {
      ui.notifications.warn(game.i18n.localize("NarutoD20.Notifications.TapMinimum"));
      return;
    }
    if (amount > reserveAvailable) {
      ui.notifications.warn(
        game.i18n.format("NarutoD20.Notifications.TapNotEnoughReserve", {
          have: reserveAvailable,
          requested: amount,
        }),
      );
      return;
    }

    const dc = this._computeDC(amount, seal, swift);

    // ── Flavor (card title) ────────────────────────────────────────
    const sealText =
      (seal !== "none" ? `, ${SEAL_LABEL[seal]}` : "") + (swift ? ", swift action" : "");
    const flavor = game.i18n.format("NarutoD20.Cards.TapReservesFlavor", {
      amount,
      seal: sealText,
    });

    // ── Roll the actor's Chakra Control skill check ─────────────────
    // This is a Chakra Control *check* (ranks, class skill, ability, skill
    // changes and context notes), not a learn check. actor.rollSkill builds the
    // parts and overwrites flavor/messageData, so we patch the roll options in
    // pf1.roll.skill.configure: Tap Reserves flavor, buff bonus and reroll flag.
    const hookId = Hooks.on("pf1.roll.skill.configure", (actor, skillId, rollOptions) => {
      if (actor !== this.actor || skillId !== "ckc") return;
      rollOptions.flavor = flavor;
      rollOptions.parts.push(...buildTapReservesBonusParts(this.actor));
      rollOptions.messageData = foundry.utils.mergeObject(
        rollOptions.messageData ?? {},
        buildNarutoRerollMessageData(this.actor, "tap-reserves"),
      );
    });
    let check;
    try {
      check = await this.actor.rollSkill("ckc", {
        skipDialog: true,
        bonus: sitBonus,
        messageMode,
        dc,
      });
    } finally {
      Hooks.off("pf1.roll.skill.configure", hookId);
    }

    if (!check) return; // cancelled or hook blocked

    // ── Determine success from the roll total ──────────────────────
    const success = check.roll.total >= dc;

    // ── Automate on success ────────────────────────────────────────
    if (success) {
      const nData = this.actor.flags?.[MODULE_ID]?.chakra ?? {};
      const newReserve = Math.max(0, (nData.reserve?.value ?? 0) - amount);
      const newTemp = (nData.pool?.temp ?? 0) + amount;

      await this.actor.update({
        [chakraReserveValuePath]: newReserve,
        [chakraPoolTempPath]: newTemp,
      });

      // Re-evaluate chakra conditions — draining the reserve may trigger
      // Low Reserves or Chakra Depletion (if reserve reaches 0).
      await checkAndUpdateConditions(this.actor);
    }

    this.close();
  }
}

/** Open the dialog from the Chakra Reserve header on the Chakra tab. */
export function registerTapReservesListener() {
  onActorSheetPart("chakra", (app, $part) => {
    $part.find(".tap-reserve-roll").on("click", (ev) => {
      ev.preventDefault();
      TapReservesDialog.open(app.actor);
    });
  });
}
