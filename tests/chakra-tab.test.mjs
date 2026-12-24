import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, describe, it } from "node:test";
import "./support/fake-applications.mjs";
import { createFakeSheets } from "./support/fake-actor-sheets.mjs";

const hooks = {};
globalThis.Application = class {};
globalThis.Hooks = { on: (name, fn) => (hooks[name] = fn) };
globalThis.game = {
  i18n: { localize: (key) => key },
  settings: { get: () => false },
};

const { registerChakraTab, registerSynckitControl } = await import("../scripts/ui/chakra-tab.mjs");

const actorWith = (hasChakra, extra = {}) => ({
  type: "character",
  items: [],
  flags: { "naruto-d20": hasChakra === undefined ? {} : { hasChakra } },
  ...extra,
});
const tabIds = (sheet) => sheet._getTabsConfig("primary").tabs.map((tab) => tab.id);

let sheets;
beforeEach(() => {
  sheets = createFakeSheets();
  globalThis.pf1 = { applications: { actor: sheets } };
});

describe("Chakra tab registration", () => {
  for (const name of ["CharacterSheetPF", "NPCSheetPF", "NPCLiteSheetPF"]) {
    it(`gives ${name} a chakra part and a last tab with the same id`, () => {
      registerChakraTab();
      const { PARTS, TABS } = sheets[name];
      assert.equal(Object.keys(PARTS)[0], "main", "Foundry requires the root part first");
      assert.equal(PARTS.chakra.template, "modules/naruto-d20/templates/actor/chakra-tab.hbs");
      assert.deepEqual(PARTS.chakra.scrollable, ["", ".techniques-body"]);
      assert.deepEqual(
        TABS.primary.tabs.map((tab) => tab.id),
        ["summary", "notes", "chakra"],
      );
      assert.equal(TABS.primary.initial, "summary");
    });
  }

  it("leaves every other sheet's definition alone", () => {
    const { LootSheetPF, VehicleSheetPF, abstract } = sheets;
    const others = [LootSheetPF, VehicleSheetPF, ...Object.values(abstract)];
    const before = others.map(({ PARTS, TABS }) => structuredClone({ PARTS, TABS }));
    registerChakraTab();
    assert.deepEqual(
      others.map(({ PARTS, TABS }) => ({ PARTS, TABS })),
      before,
    );
  });
});

describe("Chakra tab own copies", () => {
  for (const name of ["CharacterSheetPF", "NPCSheetPF", "NPCLiteSheetPF"]) {
    it(`replaces ${name}'s PARTS and TABS instead of changing PF1e's objects`, () => {
      const { PARTS, TABS } = sheets[name];
      const before = structuredClone({ PARTS, TABS });
      registerChakraTab();
      assert.deepEqual({ PARTS, TABS }, before);
      assert.ok(Object.hasOwn(sheets[name], "PARTS") && Object.hasOwn(sheets[name], "TABS"));
    });
  }
});

describe("Chakra tab visibility", () => {
  beforeEach(() => registerChakraTab());

  for (const name of ["CharacterSheetPF", "NPCSheetPF", "NPCLiteSheetPF"]) {
    it(`shows by default and hides without chakra on ${name}`, () => {
      const shown = new sheets[name](actorWith(undefined));
      assert.ok(tabIds(shown).includes("chakra"));
      assert.ok("chakra" in shown._configureRenderParts({}));

      const hidden = new sheets[name](actorWith(false));
      assert.deepEqual(tabIds(hidden), ["summary", "notes"]);
      assert.ok(!("chakra" in hidden._configureRenderParts({})));
    });
  }

  it("goes back to Summary, and stays there when chakra returns", () => {
    const sheet = new sheets.CharacterSheetPF(actorWith(false));
    sheet.tabGroups.primary = "chakra";
    sheet._configureRenderParts({});
    assert.equal(sheet.tabGroups.primary, "summary");

    sheet.actor = actorWith(true);
    sheet._configureRenderParts({});
    assert.ok(tabIds(sheet).includes("chakra"));
    assert.equal(sheet.tabGroups.primary, "summary");
  });

  it("keeps another open tab when chakra is turned off", () => {
    const sheet = new sheets.CharacterSheetPF(actorWith(false));
    sheet.tabGroups.primary = "notes";
    sheet._configureRenderParts({});
    assert.equal(sheet.tabGroups.primary, "notes");
  });

  it("does not disturb other tab groups or the limited sheet", () => {
    const sheet = new sheets.CharacterSheetPF(actorWith(false, { limited: true }));
    assert.deepEqual(sheet._getTabsConfig("skills").tabs, []);
    assert.deepEqual(sheet._configureRenderParts({}), { limited: {} });
    assert.equal(
      new sheets.NPCLiteSheetPF(actorWith(false))._getTabsConfig("spellcasting") ?? null,
      null,
    );
  });
});

describe("Chakra part context", () => {
  it("gives the template the level that shows the secondary affinity", async () => {
    registerChakraTab();
    const actor = actorWith(true);
    actor.system = { details: { level: { value: 0 }, cr: { total: 10 } } };
    const sheet = new sheets.NPCLiteSheetPF(actor);
    const chakra = await sheet._preparePartContext("chakra", {}, {});
    assert.equal(chakra.characterLevel, 10);
  });

  it("adds flags and techniques to the chakra part only", async () => {
    registerChakraTab();
    const actor = actorWith(true);
    const sheet = new sheets.NPCLiteSheetPF(actor);

    const chakra = await sheet._preparePartContext("chakra", { editable: true }, {});
    assert.equal(chakra.flags, actor.flags);
    assert.equal(chakra.editable, true);
    assert.equal(chakra.techniques.count, 0);
    assert.equal(chakra.techniques.tabs[0].key, "all");

    const summary = await sheet._preparePartContext("summary", {}, {});
    assert.deepEqual(summary, { partId: "summary" });
  });
});

describe("Synckit window control", () => {
  const controlsFor = (app) => {
    registerSynckitControl();
    const controls = [{ action: "rest" }];
    hooks.getHeaderControlsActorSheetPF(app, controls);
    return controls;
  };

  it("comes first on character and npc sheets", () => {
    for (const type of ["character", "npc"]) {
      const [control, ...rest] = controlsFor({ actor: { type }, isSafeEditable: true });
      assert.equal(control.label, "NarutoD20.Synckit.HeaderButton");
      assert.equal(control.visible, true);
      assert.equal(typeof control.onClick, "function");
      assert.equal(rest.length, 1);
    }
  });

  it("is hidden from who cannot edit and absent on other actors", () => {
    const [control] = controlsFor({ actor: { type: "npc" }, isSafeEditable: false });
    assert.equal(control.visible, false);
    assert.equal(controlsFor({ actor: { type: "vehicle" }, isSafeEditable: true }).length, 1);
  });
});

// PF1e's displayCard refuses anyone who does not own the actor. Play mode and a
// pending migration do not matter to it, so `editable` would be the wrong check.
it("offers the chat card on a technique's icon to owners only", () => {
  const template = readFileSync(
    new URL("../templates/actor/chakra-tab.hbs", import.meta.url),
    "utf8",
  );
  const icons = template.match(/<div class="item-image[^>]*>/g);
  assert.equal(icons.length, 1);
  assert.match(
    icons[0],
    /item-image\{\{#unless @root\.isOwner\}\} no-hover\{\{\/unless\}\}"/,
    "PF1e's no-hover class drops the chat icon on hover",
  );
  assert.match(icons[0], /\{\{#if @root\.isOwner\}\}data-action="displayItemCard"\{\{\/if\}\}/);
});
