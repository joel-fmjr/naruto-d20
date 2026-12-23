/** Whether to skip PF1e's roll dialog: the player's setting, inverted while shift is held. */
export function skipRollDialog(event = null) {
  const skip = game.settings.get("pf1", "skipRollDialogs") === true;
  return event?.shiftKey ? !skip : skip;
}

/**
 * Roll a d20 check of our own with PF1e's dialog. `pf1.dice.d20Roll` rolls at
 * once since v12, so the dialog has to be shown first.
 *
 * @returns {Promise<{roll, message} | null>} null when the dialog was closed.
 */
export async function rollD20Check({ event = null, ...options }) {
  if (!skipRollDialog(event)) {
    const formData = await pf1.dice.dialog.prompt({ ...options, rollTermFormula: options.dice });
    if (!formData) return null;
    options.formData = formData;
  }
  return pf1.dice.d20Roll(options);
}
