/**
 * Foundry 14's window classes, reduced to what our dialogs and windows use.
 * Importing this first lets modules that extend them load under Node; the real
 * classes are checked in Foundry.
 */

class ApplicationV2 {
  static RENDER_STATES = { CLOSING: -2, CLOSED: -1, RENDERED: 2 };
  rendered = false;
  async close() {
    this.closed = true;
    return this;
  }
  async render() {
    return this;
  }
  async _onRender() {}
  _attachFrameListeners() {}
}

globalThis.Application ??= class {
  async close() {}
};
globalThis.foundry ??= {};
globalThis.foundry.applications ??= {};
globalThis.foundry.applications.instances ??= new Map();
globalThis.foundry.applications.api ??= {
  ApplicationV2,
  HandlebarsApplicationMixin: (Base) => class extends Base {},
};

const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#x27;" };
export const escapeHTML = (value) => String(value).replace(/[&<>"']/g, (char) => ENTITIES[char]);

/** A form holding `fields`, found by the `name` in a selector. */
const fakeForm = (fields) => ({
  querySelector: (selector) => {
    const name = selector.match(/name=["']?([\w-]+)/)?.[1];
    return name in fields ? { value: String(fields[name]) } : null;
  },
});

/**
 * Stand in for DialogV2. Each entry of `answers` answers one dialog in turn:
 * `{ press, fields }` presses a button, `null` dismisses it (X or Escape).
 * Like Foundry's, a button whose callback returns nothing answers its action.
 *
 * Call after the test has set `globalThis.foundry`.
 */
export function answerDialogs(...answers) {
  const opened = [];
  globalThis.foundry.applications.api = {
    ...globalThis.foundry.applications.api,
    DialogV2: {
      async wait(config) {
        opened.push(config);
        if (!answers.length) throw new Error(`Unexpected dialog: ${config.window.title}`);
        const answer = answers.shift();
        if (!answer) {
          if (config.rejectClose) throw new Error("Dialog was dismissed");
          return null;
        }
        const button = config.buttons.find(({ action }) => action === answer.press);
        if (!button) throw new Error(`No button "${answer.press}"`);
        const pressed = { form: fakeForm(answer.fields ?? {}) };
        return (await button.callback?.({}, pressed, {})) ?? button.action;
      },
    },
  };
  return opened;
}
