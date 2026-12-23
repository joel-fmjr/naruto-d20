/**
 * Ask a question in a non-modal DialogV2.
 *
 * Each button answers with its `value`, or with what its `read` takes from the
 * dialog's form. Closing the window or pressing Escape answers `dismissed`.
 * Foundry would answer a button whose value is null with the button's name, so
 * answers travel wrapped.
 *
 * Text the user typed (names) must be escaped before it goes into `content`.
 *
 * @param {object} config
 * @param {string} config.title
 * @param {string} config.content
 * @param {Array<{action: string, label: string, icon?: string, default?: boolean,
 *   value?: any, read?: (form: HTMLFormElement) => any}>} config.buttons
 * @param {any} [config.dismissed]
 */
export async function askDialog({ title, content, buttons, dismissed = null }) {
  const answer = await foundry.applications.api.DialogV2.wait({
    window: { title },
    classes: ["pf1-v2", "naruto-dialog"],
    position: { width: 400 },
    content,
    buttons: buttons.map(({ value, read, ...button }) => ({
      ...button,
      callback: (_event, pressed) => ({ value: read ? read(pressed.form) : value }),
    })),
    rejectClose: false,
  });
  return answer ? answer.value : dismissed;
}

/** Longer than Foundry itself waits for the closing animation. */
const CLOSING_TIMEOUT = 1500;

/**
 * Wait for the windows being closed to finish their animation.
 *
 * Updating an actor makes PF1e prepare all of its data again. On a large actor that
 * blocks the page for longer than the animation lasts, so a window closing at that
 * moment freezes, already empty, and then vanishes.
 */
export async function closingWindowsGone() {
  const { api, instances } = foundry.applications;
  const closing = [...instances.values()].filter(
    (app) => app.state === api.ApplicationV2.RENDER_STATES.CLOSING,
  );
  if (!closing.length) return;

  let timer;
  await Promise.race([
    Promise.all(
      closing.map(
        (app) => new Promise((resolve) => app.addEventListener("close", resolve, { once: true })),
      ),
    ),
    new Promise((resolve) => (timer = setTimeout(resolve, CLOSING_TIMEOUT))),
  ]);
  clearTimeout(timer);
}

/**
 * Show an actor's window of one kind, reusing the one already open so two of
 * them never fight over an element id.
 *
 * @param {string} kind - Prefix of the window's id.
 * @param {Actor} actor - Told apart by uuid: unlinked tokens share their actor's id.
 * @param {(id: string) => ApplicationV2} create
 */
export function openActorWindow(kind, actor, create) {
  const id = `${kind}-${actor.uuid.replaceAll(".", "-")}`;
  const app = foundry.applications.instances.get(id) ?? create(id);
  return app.render({ force: true });
}
