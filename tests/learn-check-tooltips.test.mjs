import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { describe, it } from "node:test";

const hooks = {};
const rendered = [];
const shown = [];

globalThis.Hooks = { on: (name, fn) => (hooks[name] = fn) };
globalThis.game = {
  i18n: { localize: (key) => key, format: (key) => key },
  tooltip: {
    activate: (element) => shown.push(element),
    deactivate: () => (shown.length = 0),
  },
};
globalThis.foundry = {
  applications: {
    handlebars: {
      renderTemplate: async (path, data) => {
        rendered.push({ path, data });
        return "";
      },
    },
  },
};

globalThis.$ = (part) => part;
/** A hover target that takes native listeners only, as the tooltips need. */
const target = (narutoTooltip) => {
  const element = {
    dataset: { narutoTooltip },
    addEventListener: (event, fn) => (element[event] = fn),
  };
  return element;
};
const targets = {
  "[data-naruto-tooltip^='learn.']": [target("learn.nin"), target("learn.nin")],
  "[data-naruto-tooltip='chakra.pool.max']": [target("chakra.pool.max")],
  "[data-naruto-tooltip='chakra.reserve.max']": [target("chakra.reserve.max")],
};
const chakraPart = { find: (selector) => targets[selector] ?? { on: () => {} } };

const actor = {
  type: "character",
  system: {},
  flags: {
    "naruto-d20": {
      learn: { nin: { base: 5, abilityMod: 0, buffBonus: 0 } },
      chakra: { pool: { max: 10 }, reserve: { max: 20 } },
    },
  },
};

const { registerLearnCheckListeners } = await import("../scripts/ui/learn-checks.mjs");
registerLearnCheckListeners();
hooks.renderActorSheetPF(
  { actor, parts: { chakra: chakraPart } },
  {},
  { editable: true },
  { parts: ["chakra"] },
);

describe("discipline and chakra max tooltips", () => {
  for (const [element] of Object.values(targets)) {
    it(`renders ${element.dataset.narutoTooltip} with the module's own template`, async () => {
      rendered.length = 0;
      await element.pointerenter();

      assert.equal(rendered.length, 1);
      const [{ path, data }] = rendered;
      assert.equal(path, "modules/naruto-d20/templates/actor/tooltip.hbs");
      assert.ok(existsSync(path.replace("modules/naruto-d20/", "")), `${path} is missing`);
      assert.equal(typeof data.header, "string");
      assert.ok(data.sources.length > 0);
      assert.ok(data.sources.every((row) => "name" in row && "value" in row));
    });
  }

  describe("while the template renders", () => {
    const [first, second] = targets["[data-naruto-tooltip^='learn.']"];

    it("stays closed when the pointer has already left", async () => {
      shown.length = 0;
      const opening = first.pointerenter();
      first.pointerleave();
      await opening;
      assert.deepEqual(shown, []);
    });

    it("opens only for the target the pointer moved on to", async () => {
      const opening = first.pointerenter();
      first.pointerleave();
      await Promise.all([opening, second.pointerenter()]);
      assert.deepEqual(shown, [second]);
      second.pointerleave();
      assert.deepEqual(shown, []);
    });
  });
});
