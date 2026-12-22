/**
 * Run `callback` each time one part of a character or NPC sheet is redrawn.
 *
 * ApplicationV2 can redraw a single part, and a redrawn part is a new element.
 * Binding listeners to that element therefore neither doubles nor loses them.
 *
 * @param {string} partId - Key in the sheet's PARTS.
 * @param {(app: ApplicationV2, $part: jQuery, context: object) => void} callback
 */
export function onActorSheetPart(partId, callback) {
  Hooks.on("renderActorSheetPF", (app, _element, context, options) => {
    if (!["character", "npc"].includes(app.actor?.type)) return;
    // `app.parts` keeps elements of parts that are no longer shown (e.g. limited view).
    if (!options.parts.includes(partId)) return;
    callback(app, $(app.parts[partId]), context);
  });
}
