import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

import "./support/fake-applications.mjs";
import { Collection, fakeCompendiumBrowser } from "./support/fake-compendium-browser.mjs";

const TECHNIQUES = "naruto-d20.techniques";
const FEATS = "naruto-d20.feats";
const technique = (name, system) => ({ name, type: "naruto-d20.technique", system });
const feat = (name, system, flags = {}) => ({
  name,
  type: "feat",
  system,
  flags: { "naruto-d20": flags },
});

let warnings, load;
const originals = {};
beforeEach(async () => {
  for (const key of ["game", "ui", "pf1", "fromUuid"]) originals[key] ??= globalThis[key];
  warnings = [];
  globalThis.ui = { notifications: { warn: (text) => warnings.push(text) } };
  globalThis.game = {
    i18n: { localize: (key) => key, format: (key) => key },
    packs: new Map([TECHNIQUES, FEATS, "world.other"].map((id) => [id, { collection: id }])),
  };
  globalThis.foundry.utils = { ...globalThis.foundry.utils, Collection };
  globalThis.foundry.applications.instances = new Map();
  globalThis.pf1 = {
    config: {
      featTypes: { feat: "Feat", trait: "Trait" },
      abilityTypes: { na: { short: "-" }, ex: { short: "Ex" }, su: { short: "Su" } },
    },
    applications: { compendiumBrowser: fakeCompendiumBrowser() },
  };
  // Fresh modules, because each keeps its window.
  load = (path) => import(`${path}?${Math.random()}`);
});

const matches = (app, entry) => [...app.filters].every((filter) => filter.applyFilter(entry));

describe("technique browser", () => {
  let open, empathy;
  beforeEach(async () => {
    ({ openTechniqueBrowser: open, openEmpathyBrowser: empathy } = await load(
      "../scripts/features/techniques/browser.mjs",
    ));
  });

  it("lists only our pack, and no world item", async () => {
    const app = await open();
    assert.deepEqual(
      app.packs.map((pack) => pack.collection),
      [TECHNIQUES],
    );
    assert.deepEqual([...app.generateWorldIndex()], []);
  });

  it("opens filtered by a rank, telling 1 from 10", async () => {
    const app = await open({ rank: "1" });
    assert.equal(matches(app, technique("a", { rank: 1 })), true);
    assert.equal(matches(app, technique("b", { rank: 10 })), false);
  });

  it("forgets the search and the filters when it opens again", async () => {
    const app = await open({ rank: "1" });
    const input = { value: "katon" };
    app.element = { querySelector: () => input };
    app._query = "katon";
    app.filters.get("discipline").choices.get("Ninjutsu").active = true;
    assert.equal(await open({ rank: "2" }), app);
    assert.equal(app._query, "");
    assert.equal(input.value, "");
    assert.equal(matches(app, technique("a", { rank: 2, discipline: "Taijutsu" })), true);
    assert.equal(matches(app, technique("b", { rank: 1 })), false);
    await open();
    assert.equal(matches(app, technique("b", { rank: 1 })), true);
  });

  it("combines choices of a group with OR, and groups with AND", async () => {
    const app = await open({ rank: "1" });
    const components = app.filters.get("components").choices;
    components.get("compHandSeals").active = true;
    components.get("compMobility").active = true;
    assert.equal(matches(app, technique("a", { rank: 1, compMobility: true })), true);
    assert.equal(matches(app, technique("b", { rank: 1, compFocus: true })), false);
    assert.equal(matches(app, technique("c", { rank: 2, compMobility: true })), false);
  });

  it("indexes the fields its filters read", async () => {
    const fields = [];
    (await open())._getAdditionalIndexFields(fields);
    for (const field of ["rank", "discipline", "complexity", "isHijutsu", "compXpCost"]) {
      assert.ok(fields.includes(`system.${field}`), field);
    }
  });

  it("shows rank and discipline on the row", async () => {
    const app = await open();
    const { details } = app.constructor._mapEntry(
      technique("a", { rank: 3, discipline: "Ninjutsu" }),
      {},
    );
    assert.deepEqual(
      details.map(({ value }) => value),
      [3, "Ninjutsu"],
    );
  });

  it("warns and opens nothing without the pack", async () => {
    game.packs.delete(TECHNIQUES);
    assert.equal(await open(), undefined);
    assert.deepEqual(warnings, ["NarutoD20.Notifications.TechniqueCompendiumNotFound"]);
  });

  it("learns from the cost of an Empathy row, and opens the sheet from the rest", async () => {
    const app = await empathy({ uuid: "Actor.a", name: "Ninja", isOwner: false });
    const { details } = app.constructor._mapEntry(
      technique("a", { rank: 3, discipline: "Ninjutsu" }),
      {},
    );
    assert.ok(details.find(({ id }) => id === "empathyCost").value >= 1);

    const click = (onCost) => ({
      target: {
        closest: (selector) => {
          if (selector === ".directory-item") return { dataset: { uuid: "uuid1" } };
          return onCost ? {} : null;
        },
      },
    });
    globalThis.fromUuid = async () => technique("a", {});
    await app._onClickEntry(click(true));
    assert.deepEqual(app.opened, []);
    // The actor is not ours: learning stops at its own permission check.
    assert.deepEqual(warnings, ["NarutoD20.Notifications.NoPermissionUpdate"]);
    await app._onClickEntry(click(false));
    assert.deepEqual(app.opened, ["uuid1"]);
  });
});

describe("feat browser", () => {
  let open;
  beforeEach(async () => {
    ({ openFeatBrowser: open } = await load("../scripts/ui/feat-browser.mjs"));
  });

  it("opens filtered by a type and filters by discipline and ability type", async () => {
    const app = await open({ subType: "trait" });
    assert.equal(matches(app, feat("a", { subType: "trait" })), true);
    assert.equal(matches(app, feat("b", { subType: "feat" })), false);

    app.filters.get("discipline").choices.get("Ninjutsu").active = true;
    app.filters.get("abilityType").choices.get("su").active = true;
    const system = { subType: "trait", abilityType: "su" };
    assert.equal(matches(app, feat("c", system, { discipline: "Ninjutsu" })), true);
    assert.equal(matches(app, feat("d", system)), false);
    assert.equal(app.filters.get("abilityType").choices.has("na"), false);
  });

  it("opens unfiltered from a section without a type", async () => {
    const app = await open({ subType: undefined });
    assert.equal(matches(app, feat("a", { subType: "feat" })), true);
  });

  it("shows type and discipline on the row", async () => {
    const app = await open();
    const values = (entry) => app.constructor._mapEntry(entry, {}).details.map((d) => d.value);
    assert.deepEqual(values(feat("a", { subType: "feat" }, { discipline: "Ninjutsu" })), [
      "Feat",
      "Ninjutsu",
    ]);
    assert.deepEqual(values(feat("b", { subType: "feat" })), ["Feat"]);
  });
});
