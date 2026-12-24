import { moduleFlagsPath } from "../core/flag-paths.mjs";

const moved = new WeakSet();

/**
 * Keep what someone is typing in one of our actor sheet fields when the sheet is redrawn,
 * for example because the GM applied damage. Foundry gives the focus back to the new field
 * but not the text, so the next digits would be added to the old number.
 */
export function registerTypedTextKeeping() {
  // The character, NPC and NPC Lite sheets, and only they, inherit from here.
  const proto = pf1.applications.actor.abstract.BaseCharacterSheetPF.prototype;
  const { _preSyncPartState, _syncPartState } = proto;

  proto._preSyncPartState = function (partId, newElement, priorElement, state) {
    _preSyncPartState.call(this, partId, newElement, priorElement, state);
    const field = priorElement.querySelector("input:focus");
    if (!field?.name.startsWith(`${moduleFlagsPath}.`) || field.value === field.defaultValue)
      return;
    moved.add(field);
    const { name, value, selectionStart, selectionEnd } = field;
    state.narutoTyped = { name, value, selectionStart, selectionEnd };
  };

  // Not async: the text must be back before the next key, and PF1e's own part can wait.
  proto._syncPartState = function (partId, newElement, priorElement, state) {
    const synced = _syncPartState.call(this, partId, newElement, priorElement, state);
    if (state.narutoTyped) restoreTyped(newElement, state.narutoTyped);
    return synced;
  };
}

function restoreTyped(part, { name, value, selectionStart, selectionEnd }) {
  const field = part.querySelector(`input[name="${name}"]`);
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
