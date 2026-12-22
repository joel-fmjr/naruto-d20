import { onActorSheetPart } from "./actor-sheet-parts.mjs";
import { NarutoFeatBrowser } from "./feat-browser.mjs";

/**
 * Injects a second Browse button (fa-scroll) next to PF1's native Browse in
 * every section header of the Features tab. Clicking it opens the
 * NarutoFeatBrowser, pre-filtered to the section's subType when available.
 * PF1e draws those header controls in edit mode only, so ours follows.
 */
export function registerFeatListListeners() {
  onActorSheetPart("features", (_app, $part) => {
    for (const controls of $part.find(".feats-body .item-list-header .item-controls")) {
      // The <ol> ancestor carries data-subtype so we can pre-select the filter.
      const subType = controls.closest("ol[data-subtype]")?.dataset.subtype ?? "";

      controls.insertAdjacentHTML(
        "beforeend",
        `
                <a class="naruto-feat-browse item-control"
                   data-tooltip="Browse Naruto Feats"
                   data-subtype="${subType}">
                  <i class="fa-solid fa-scroll" inert></i>
                </a>
            `,
      );
    }

    $part.find(".naruto-feat-browse").on("click", (ev) => {
      ev.preventDefault();
      const subType = ev.currentTarget.dataset.subtype || undefined;
      new NarutoFeatBrowser({ subType }).render(true);
    });
  });
}
