import { MODULE_ID } from "../../core/constants.mjs";
import { analyzeActor, syncSelected, STATUS } from "./sync.mjs";
import { openActorWindow } from "../../ui/dialogs.mjs";

/** Per-status display metadata. `sync: true` means the row gets a (checked) checkbox. */
const STATUS_META = {
  [STATUS.OUT_OF_DATE]: {
    label: "NarutoD20.Synckit.Status.OutOfDate",
    css: "out-of-date",
    icon: "fa-triangle-exclamation",
    sync: true,
  },
  [STATUS.UP_TO_DATE]: {
    label: "NarutoD20.Synckit.Status.UpToDate",
    css: "up-to-date",
    icon: "fa-circle-check",
    sync: false,
  },
  [STATUS.ORPHAN]: {
    label: "NarutoD20.Synckit.Status.Orphan",
    css: "orphan",
    icon: "fa-link-slash",
    sync: false,
  },
};

const STATUS_ORDER = { [STATUS.OUT_OF_DATE]: 0, [STATUS.ORPHAN]: 1, [STATUS.UP_TO_DATE]: 2 };

/**
 * Technique Synckit — per-actor window that lists each embedded technique with a
 * status badge (out of date / up to date / not in compendium) and re-syncs the
 * selected out-of-date ones from the `naruto-d20.techniques` compendium.
 */
export class TechniqueSynckitApp extends foundry.applications.api.HandlebarsApplicationMixin(
  foundry.applications.api.ApplicationV2,
) {
  static DEFAULT_OPTIONS = {
    classes: ["pf1-v2", "naruto-technique-synckit"],
    window: { icon: "fa-solid fa-kit-medical", resizable: true },
    position: { width: 560, height: "auto" },
    actions: {
      selectOutdated: TechniqueSynckitApp.#onSelectOutdated,
      sync: TechniqueSynckitApp.#onSync,
    },
  };

  static PARTS = {
    list: {
      template: `modules/${MODULE_ID}/templates/actor/technique-synckit.hbs`,
      scrollable: [".synckit-list"],
    },
  };

  #syncing = false;

  constructor({ actor, ...options }) {
    super(options);
    this.actor = actor;
  }

  static open(actor) {
    return openActorWindow("naruto-technique-synckit", actor, (id) => new this({ actor, id }));
  }

  get title() {
    const base = game.i18n.localize("NarutoD20.Synckit.Title");
    return this.actor?.name ? `${base} — ${this.actor.name}` : base;
  }

  /** @override */
  async _prepareContext() {
    const rows = await analyzeActor(this.actor);

    const decorated = rows
      .map((r) => {
        const meta = STATUS_META[r.status] ?? STATUS_META[STATUS.ORPHAN];
        return {
          ...r,
          statusLabel: game.i18n.localize(meta.label),
          statusCss: meta.css,
          statusIcon: meta.icon,
          syncable: meta.sync,
        };
      })
      .sort(
        (a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.name.localeCompare(b.name),
      );

    const counts = {
      outOfDate: rows.filter((r) => r.status === STATUS.OUT_OF_DATE).length,
      upToDate: rows.filter((r) => r.status === STATUS.UP_TO_DATE).length,
      orphan: rows.filter((r) => r.status === STATUS.ORPHAN).length,
    };

    return {
      rows: decorated,
      counts,
      hasRows: rows.length > 0,
      hasOutOfDate: counts.outOfDate > 0,
    };
  }

  static #onSelectOutdated() {
    for (const box of this.element.querySelectorAll("input.synckit-pick")) box.checked = true;
  }

  static async #onSync(_event, target) {
    if (this.#syncing || !this.actor.isOwner) return;
    const ids = [...this.element.querySelectorAll("input.synckit-pick:checked")].map(
      (box) => box.dataset.itemId,
    );
    if (!ids.length) {
      ui.notifications.warn(game.i18n.localize("NarutoD20.Synckit.NothingSelected"));
      return;
    }
    this.#syncing = true;
    target.disabled = true;
    try {
      const count = await syncSelected(this.actor, ids);
      ui.notifications.info(game.i18n.format("NarutoD20.Synckit.Synced", { count }));
    } finally {
      this.#syncing = false;
      await this.render();
    }
    this.actor?.sheet?.render();
  }
}
