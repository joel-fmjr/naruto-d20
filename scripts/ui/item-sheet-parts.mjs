import { MODULE_ID } from "../core/constants.mjs";

/**
 * Add the module's markup to one part of a PF1e item sheet, and of the sheets
 * that inherit from it, each time that part is drawn.
 *
 * Added while the part is drawn, not in a render hook: Foundry gives focus back to
 * the field being edited before that hook runs, and the field must already exist.
 * A failure is logged and leaves PF1e's sheet as it was.
 *
 * @param {Function} SheetClass - PF1e item sheet class.
 * @param {string} partId - Key in the sheet's PARTS.
 * @param {(item: Item, part: HTMLElement, context: object) => Promise<void>} add
 */
export function addToItemSheetPart(SheetClass, partId, add) {
  const proto = SheetClass.prototype;
  const { _renderHTML } = proto;

  proto._renderHTML = async function (context, options) {
    const rendered = await _renderHTML.call(this, context, options);
    if (rendered[partId]) {
      try {
        await add(this.item, rendered[partId], context);
      } catch (error) {
        console.error(`${MODULE_ID} | could not add to the ${partId} of ${this.item.name}`, error);
      }
    }
    return rendered;
  };
}
