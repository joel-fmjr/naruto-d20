import { moduleFlagsPath } from "../core/flag-paths.mjs";

const moved = new WeakSet();

/**
 * Keep what someone is typing in one of our actor sheet fields when the sheet is redrawn,
 * for example because the GM applied damage. Foundry gives the focus back to the new field
 * but not the text, so the next digits would be added to the old number.
 */
export function registerTypedTextKeeping() {
  const proto = pf1.applications.actor.ActorSheetPF.prototype;
  const { _replaceHTML } = proto;

  proto._replaceHTML = function ($element, $html) {
    const typed = takeTyped($element.find("input:focus")[0]);
    _replaceHTML.call(this, $element, $html);
    if (typed) restoreTyped($html.find(`input[name="${typed.name}"]`)[0], typed);
  };
}

function takeTyped(field) {
  if (!field?.name.startsWith(`${moduleFlagsPath}.`) || field.value === field.defaultValue) return;
  moved.add(field);
  const { name, value, selectionStart, selectionEnd } = field;
  return { name, value, selectionStart, selectionEnd };
}

function restoreTyped(field, { value, selectionStart, selectionEnd }) {
  if (!field) return;
  field.value = value;
  // Number fields have no cursor position to read or set.
  if (selectionStart !== null) field.setSelectionRange(selectionStart, selectionEnd);

  // The browser only reports a change typed in this very field, so report the rest.
  let reported = false;
  field.addEventListener("change", () => (reported = true), { once: true });
  field.addEventListener("focusout", () => {
    // Another redraw also takes the focus away, and the text goes on to the next field.
    if (reported || moved.has(field) || field.value === field.defaultValue) return;
    field.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
