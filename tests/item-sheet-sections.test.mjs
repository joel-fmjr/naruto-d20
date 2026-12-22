import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

let failTemplate = false;
const DELETE = Symbol("delete");
globalThis._del = DELETE;
const hooks = {};
globalThis.Hooks = { on: (name, fn) => (hooks[name] = fn) };
globalThis.foundry = {
  applications: {
    handlebars: {
      renderTemplate: async (path, data) => {
        if (failTemplate) throw new Error("broken template");
        return { template: path.split("/").at(-1), ...data };
      },
    },
  },
  utils: {
    getProperty: (object, path) => path.split(".").reduce((node, key) => node?.[key], object),
  },
};

const RANK_ANCHOR = 'select[name="system.subType"]';
const WEALTH_ANCHOR = ":scope > header";

/** A freshly drawn part: records what is inserted after its anchors. */
function fakePart() {
  const inserted = [];
  const anchor = (selector) => ({
    insertAdjacentHTML: (position, html) => inserted.push({ selector, position, html }),
  });
  return {
    inserted,
    querySelector(selector) {
      if (selector === RANK_ANCHOR) return { closest: () => anchor(selector) };
      if (selector === WEALTH_ANCHOR) return anchor(selector);
      return null;
    },
  };
}

/** PF1e 12.1's inheritance between the sheets that matter here. */
function createFakeSheets() {
  class ActionItemSheetPF {
    constructor(item) {
      this.item = item;
    }
    async _renderHTML(_context, { parts }) {
      return Object.fromEntries(parts.map((id) => [id, fakePart()]));
    }
  }
  class BuffSheetPF extends ActionItemSheetPF {}
  class PhysicalItemSheetPF extends ActionItemSheetPF {}
  class ContainerSheetPF extends PhysicalItemSheetPF {}
  class FeatureSheetPF extends ActionItemSheetPF {}
  class TechniqueSheetPF extends ActionItemSheetPF {}
  globalThis.pf1 = {
    applications: { item: { BuffSheetPF, abstract: { PhysicalItemSheetPF } } },
  };
  return { BuffSheetPF, ContainerSheetPF, FeatureSheetPF, TechniqueSheetPF };
}

const { registerRankGrantConfig } = await import("../scripts/ui/rank-grant-config.mjs");
const { registerWealthDcConfig } = await import("../scripts/ui/wealth-dc-config.mjs");

let sheets;
beforeEach(() => {
  failTemplate = false;
  sheets = createFakeSheets();
  registerRankGrantConfig();
  registerWealthDcConfig();
});

const ALL_PARTS = ["header", "sidebar", "details"];
const draw = (SheetClass, item, { parts = ALL_PARTS, editable = true } = {}) =>
  new SheetClass(item)._renderHTML({ editable }, { parts });
const insertions = (rendered) =>
  Object.entries(rendered).flatMap(([partId, part]) =>
    part.inserted.map((entry) => ({ partId, ...entry })),
  );
const itemWith = (flags = {}) => ({ name: "Item", flags: { "naruto-d20": flags } });

describe("Naruto Rank on buff sheets", () => {
  const section = async (flags, options) => {
    const found = insertions(await draw(sheets.BuffSheetPF, itemWith(flags), options));
    assert.equal(found.length, 1);
    return found[0];
  };

  it("goes once after the Category field of each redrawn Details part", async () => {
    for (let redraw = 0; redraw < 2; redraw++) {
      const { partId, selector, position, html } = await section({});
      assert.deepEqual([partId, selector, position], ["details", RANK_ANCHOR, "afterend"]);
      assert.equal(html.template, "rank-grant-config.hbs");
    }
  });

  it("leaves a redraw without Details alone", async () => {
    const rendered = await draw(sheets.BuffSheetPF, itemWith(), { parts: ["sidebar"] });
    assert.deepEqual(insertions(rendered), []);
  });

  it("offers an unmarked buff as temporary ranks of no type", async () => {
    const { html } = await section({});
    assert.equal(html.flagPath, "flags.naruto-d20.maintenanceBuff");
    assert.deepEqual([html.key, html.grantType, html.isPaid], ["", "temp", false]);
  });

  it("shows a saved manual grant", async () => {
    const { html } = await section({ maintenanceBuff: { key: "KOUSOKU", grantType: "penalty" } });
    assert.deepEqual([html.key, html.grantType, html.isPaid], ["KOUSOKU", "penalty", false]);
  });

  it("marks a technique's own rank buff as paid", async () => {
    const { html } = await section({ maintenanceBuff: { key: "JOURYOKU" } });
    assert.equal(html.isPaid, true);
  });

  it("stays off the buffs a technique maintains, which are not ranks", async () => {
    const flags = { maintenanceBuff: { sourceTechniqueId: "tech1", model: "toggle" } };
    assert.deepEqual(insertions(await draw(sheets.BuffSheetPF, itemWith(flags))), []);
  });

  describe("when the sheet saves", () => {
    /** What is left to save when the form also submits the two selectors. */
    const save = (stored, submitted, other = {}) => {
      const changes = {
        ...other,
        flags: { "naruto-d20": { maintenanceBuff: submitted } },
      };
      hooks.preUpdateItem({ type: "buff", flags: { "naruto-d20": stored } }, changes);
      return changes;
    };

    it("writes no flag on a common buff", () => {
      const changes = save({}, { key: "", grantType: "temp" }, { name: "Haste" });
      assert.deepEqual(changes, { name: "Haste" });
    });

    it("keeps the module's other flags in the same save", () => {
      const changes = { flags: { "naruto-d20": { note: 1, maintenanceBuff: { key: "" } } } };
      hooks.preUpdateItem({ type: "buff", flags: {} }, changes);
      assert.deepEqual(changes, { flags: { "naruto-d20": { note: 1 } } });
    });

    it("saves a grant that has a type", () => {
      const grant = { key: "KOUSOKU", grantType: "bonus" };
      const changes = save({}, grant);
      assert.deepEqual(changes.flags["naruto-d20"].maintenanceBuff, grant);
    });

    it("saves a new mode on a grant", () => {
      const stored = { maintenanceBuff: { key: "KOUSOKU", grantType: "temp" } };
      const changes = save(stored, { grantType: "bonus" });
      assert.deepEqual(changes.flags["naruto-d20"].maintenanceBuff, { grantType: "bonus" });
    });

    it("removes the whole mark when the type goes back to None", () => {
      const stored = { maintenanceBuff: { key: "KOUSOKU", grantType: "temp" } };
      assert.equal(save(stored, { key: "" }).flags["naruto-d20"].maintenanceBuff, DELETE);
    });

    it("leaves automation's own updates alone", () => {
      const stored = { maintenanceBuff: { sourceTechniqueId: "tech1" } };
      const changes = save(stored, { startRound: 3 });
      assert.deepEqual(changes.flags["naruto-d20"].maintenanceBuff, { startRound: 3 });
    });
  });

  it("is read only when the sheet is", async () => {
    assert.equal((await section({}, { editable: false })).html.editable, false);
    assert.equal((await section({})).html.editable, true);
  });
});

describe("Wealth DC on physical item sheets", () => {
  const field = async (flags, options) => {
    const found = insertions(await draw(sheets.ContainerSheetPF, itemWith(flags), options));
    assert.equal(found.length, 1);
    return found[0];
  };

  it("goes once below the header of each redrawn sidebar", async () => {
    for (let redraw = 0; redraw < 2; redraw++) {
      const { partId, selector, position, html } = await field({});
      assert.deepEqual([partId, selector, position], ["sidebar", WEALTH_ANCHOR, "afterend"]);
      assert.equal(html.template, "wealth-dc-config.hbs");
      assert.equal(html.flagPath, "flags.naruto-d20.wealthDc");
    }
  });

  it("shows the saved number, zero included, and nothing when unset", async () => {
    assert.equal((await field({ wealthDc: 18 })).html.value, 18);
    assert.equal((await field({ wealthDc: 0 })).html.value, 0);
    assert.equal((await field({ wealthDc: null })).html.value, "");
    assert.equal((await field({})).html.value, "");
  });

  it("is read only when the sheet is", async () => {
    assert.equal((await field({}, { editable: false })).html.editable, false);
  });
});

describe("item sheet sections", () => {
  it("stay off feat, spell and technique sheets", async () => {
    for (const SheetClass of [sheets.FeatureSheetPF, sheets.TechniqueSheetPF]) {
      assert.deepEqual(insertions(await draw(SheetClass, itemWith())), []);
    }
  });

  it("are left out, with a log, when building one fails", async (t) => {
    const log = t.mock.method(console, "error", () => {});
    failTemplate = true;
    for (const SheetClass of [sheets.BuffSheetPF, sheets.ContainerSheetPF]) {
      const rendered = await draw(SheetClass, itemWith());
      assert.deepEqual(Object.keys(rendered), ALL_PARTS);
      assert.deepEqual(insertions(rendered), []);
    }
    assert.equal(log.mock.callCount(), 2);
  });
});
