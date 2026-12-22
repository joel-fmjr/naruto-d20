import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { describe, it } from "node:test";

const hooks = {};
const handlers = {};
const rendered = [];

globalThis.HTMLElement = class HTMLElement {};
globalThis.Hooks = { on: (name, fn) => (hooks[name] = fn) };
globalThis.game = {
  i18n: { localize: (key) => key, format: (key) => key },
  tooltip: { activate: () => {}, deactivate: () => {} },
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

const html = {
  find(selector) {
    const chain = {
      off: () => chain,
      on: (event, fn) => {
        if (event === "pointerenter") handlers[selector] = fn;
        return chain;
      },
    };
    return chain;
  },
};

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
hooks.renderActorSheetPF({ actor }, html, {});

describe("discipline and chakra max tooltips", () => {
  for (const [selector, tooltip] of [
    ["[data-naruto-tooltip^='learn.']", "learn.nin"],
    ["[data-naruto-tooltip='chakra.pool.max']", "chakra.pool.max"],
    ["[data-naruto-tooltip='chakra.reserve.max']", "chakra.reserve.max"],
  ]) {
    it(`renders ${tooltip} with the module's own template`, async () => {
      rendered.length = 0;
      await handlers[selector].call({ dataset: { narutoTooltip: tooltip } });

      assert.equal(rendered.length, 1);
      const [{ path, data }] = rendered;
      assert.equal(path, "modules/naruto-d20/templates/actor/tooltip.hbs");
      assert.ok(existsSync(path.replace("modules/naruto-d20/", "")), `${path} is missing`);
      assert.equal(typeof data.header, "string");
      assert.ok(data.sources.length > 0);
      assert.ok(data.sources.every((row) => "name" in row && "value" in row));
    });
  }
});
