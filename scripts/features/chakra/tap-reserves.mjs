import { MODULE_ID } from "../../core/constants.mjs";
import { chakraPoolTempPath, chakraReserveValuePath } from "../../core/flag-paths.mjs";
import { buildTapReservesBonusParts } from "./bonus-sources.mjs";
import { checkAndUpdateConditions } from "./conditions.mjs";
import { buildNarutoRerollMessageData } from "../chat/rerolls.mjs";
import { computeTapReservesDC } from "./tap-reserves-dc.mjs";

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
export class TapReservesDialog extends Application {
  constructor(actor, options = {}) {
    super(options);
    this.actor = actor;
  }

  /** @override */
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "tap-reserves-dialog",
      classes: ["pf1", "dialog"],
      template: `modules/${MODULE_ID}/templates/actor/tap-reserves-dialog.hbs`,
      title: game.i18n.localize("NarutoD20.App.TapReserves"),
      width: 380,
      height: "auto",
    });
  }

  /** @override */
  getData() {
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
  activateListeners(html) {
    super.activateListeners(html);

    // Live DC update when amount or seal type changes
    html
      .find(".tap-amount, [name='seal-type'], .tap-swift")
      .on("input change", () => this._updateDC(html));

    // Initialise DC display to match default values
    this._updateDC(html);

    html.find(".roll-btn").on("click", () => this._onRoll(html));
    html.find(".cancel-btn").on("click", () => this.close());

    // Allow Enter key to confirm
    html.find(".tap-amount").on("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        this._onRoll(html);
      }
    });
  }

  // ── Private helpers ──────────────────────────────────────────────────

  _readValues(html) {
    const amount = parseInt(html.find(".tap-amount").val()) || 0;
    const seal = html.find("[name='seal-type']:checked").val() || "none";
    const swift = html.find(".tap-swift").is(":checked");
    const sitBonus = html.find(".situational-bonus").val()?.trim() ?? "";
    const messageMode =
      html.find(".message-mode").val() || game.settings.get("core", "messageMode");
    return { amount, seal, swift, sitBonus, messageMode };
  }

  _computeDC(amount, seal, swift = false) {
    return computeTapReservesDC(amount, seal, swift);
  }

  _updateDC(html) {
    const { amount, seal, swift } = this._readValues(html);
    const dc = this._computeDC(Math.max(0, amount), seal, swift);
    html.find(".tap-dc-value").text(dc);
  }

  async _onRoll(html) {
    const { amount, seal, swift, sitBonus, messageMode } = this._readValues(html);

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

/**
 * Wire the .tap-reserve-roll click listener via renderActorSheetPF.
 * Called once during the "setup" hook in main.mjs.
 */
export function registerTapReservesListener() {
  Hooks.on("renderActorSheetPF", (app, html) => {
    if (!["character", "npc"].includes(app.actor.type)) return;
    const $html = html instanceof HTMLElement ? $(html) : html;

    $html
      .find(".tap-reserve-roll")
      .off("click")
      .on("click", (ev) => {
        ev.preventDefault();
        new TapReservesDialog(app.actor).render(true);
      });
  });
}
