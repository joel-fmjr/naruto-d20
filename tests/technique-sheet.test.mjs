import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { beforeEach, describe, it } from "node:test";
import { installItemSheets, mergeObject } from "./support/fake-item-sheets.mjs";

const bases = await installItemSheets();
const { createTechniqueItemSheet } = await import("../scripts/features/techniques/sheet.mjs");
const { applyPresetToForm } = await import("../scripts/features/techniques/sheet-form.mjs");
const { withStoredChoice, buildDescriptorChoices } =
  await import("../scripts/features/techniques/sheet-context.mjs");

function storedTechnique() {
  return {
    rank: 4,
    descriptors: ["Paper", "Fire"],
    isHijutsu: false,
    isKinjutsu: false,
    isCombination: false,
    actions: { actA0001: { name: "Use" }, actB0001: { name: "Area" } },
    changes: { chgA0001: { formula: "2", target: "ac" } },
    scriptCalls: { scrA0001: { name: "Hook", value: "1" } },
    flags: { boolean: ["kept"], dictionary: { kept: "1" } },
    links: {
      prerequisites: [
        { _id: "preA0001", uuid: "Item.a", name: "A", img: "a.webp", minimumMastery: 1 },
        { _id: "preB0001", uuid: "Item.b", name: "B", img: "b.webp", minimumMastery: 0 },
      ],
      supplements: [{ uuid: "Item.c", name: "C" }],
      children: [],
    },
    learning: {
      learned: true,
      ignorePrerequisites: false,
      progress: 1,
      trainingBlocks: 3,
      chakraSpent: 12,
      selectedDiscipline: "Ninjutsu",
    },
    masteryLearning: { progress: 1, trainingBlocks: 2 },
    automation: {
      enabled: true,
      dispelBonusCap: 10,
      damageTransform: { enabled: true, multiplier: 2, damageType: "cold" },
      empower: { enabled: true, damageTypes: ["fire"], costPerStep: 2 },
      maintenance: { enabled: true, resource: "hp", heal: "1d4", clearConditions: "prone" },
    },
    weaponAttack: {
      enabled: true,
      filter: "unarmedOnly",
      damageParts: [
        { formula: "2", types: ["cold"] },
        { formula: "1d4", types: [] },
      ],
      nonCritDamageParts: [{ formula: "1", types: ["fire"] }],
      extraAttacks: [{ formula: "-5", name: "Second" }],
      suppressNaturalAttack: true,
    },
  };
}

function makeItem({ system = storedTechnique(), actor = null, isOwner = true } = {}) {
  const updates = [];
  return {
    type: "naruto-d20.technique",
    uuid: "Item.self",
    name: "Technique",
    actor,
    isOwner,
    updates,
    system: { ...structuredClone(system), _source: system },
    async update(changes) {
      updates.push(changes);
    },
  };
}

for (const [label, Base] of Object.entries(bases)) {
  describe(`technique sheet on ${label}`, () => {
    let TechniqueItemSheet;
    beforeEach(() => {
      pf1.applications = { item: { abstract: { ActionItemSheetPF: Base } } };
      game.user.isGM = true;
      game.settings = { get: () => "standard" };
      ui.warnings.length = 0;
      TechniqueItemSheet = createTechniqueItemSheet();
    });

    const open = (item = makeItem(), options = {}) =>
      new TechniqueItemSheet({ document: item, ...options });
    const submit = (item, object) => open(item)._processFormData(null, {}, { object });

    it("keeps the class name and CSS class other code can rely on", () => {
      assert.ok(TechniqueItemSheet.prototype instanceof Base);
      assert.equal(TechniqueItemSheet.name, "TechniqueItemSheet");
      assert.ok(TechniqueItemSheet.DEFAULT_OPTIONS.classes.includes("naruto-d20-technique-sheet"));
    });

    it("adds the automation and prerequisites tabs to its own copy of PF1e's", () => {
      const sheet = open(makeItem({ actor: {} }));
      sheet.item.system.schema = { fields: { changes: {}, uses: { fields: {} } } };
      const primary = sheet._getTabsConfig("primary");
      const links = sheet._getTabsConfig("links");
      assert.deepEqual(
        primary.tabs.map((tab) => tab.id),
        ["description", "details", "changes", "links", "advanced", "automation"],
      );
      assert.equal(primary.initial, "description");
      assert.deepEqual(
        links.tabs.map((tab) => tab.id),
        ["prerequisites", "supplements", "children"],
      );
      assert.equal(links.initial, "prerequisites");
      assert.equal(Base.TABS.primary.tabs.length, 5);
      assert.equal(Base.TABS.links.tabs.length, 2);
    });

    it("lets a technique with unsaved conversions be edited, unless it is locked", () => {
      const system = { ...storedTechnique(), _pending: { actions: true } };
      assert.equal(open(makeItem({ system })).isSafeEditable, true);
      assert.equal(open(makeItem({ system }), { editable: false }).isSafeEditable, false);
      const other = new (class extends Base {})({ document: makeItem({ system }) });
      assert.equal(other.isSafeEditable, false, "other sheets keep PF1e's lock");
    });

    it("saves an edit without touching any record it does not show", () => {
      const item = makeItem();
      const changes = submit(item, { name: "Renamed", "system.rank": 7 });
      assert.deepEqual(changes, { name: "Renamed", system: { rank: 7 } });

      const saved = mergeObject(structuredClone(item.system._source), changes.system);
      assert.deepEqual(saved, { ...storedTechnique(), rank: 7 });
    });

    it("saves learning, mastery and automation beside the values that have no field", () => {
      const item = makeItem();
      const changes = submit(item, {
        "system.learning.learned": false,
        "system.learning.progress": 0,
        "system.learning.successesOverride": null,
        "system.masteryLearning.progress": 0,
        "system.automation.enabled": false,
        "system.automation.empower.enabled": true,
        "system.automation.empower.damageTypes": "fire, cold,, ",
        "system.automation.maintenance.enabled": false,
      });
      const saved = mergeObject(structuredClone(item.system._source), changes.system);
      const before = storedTechnique();
      assert.deepEqual(saved.learning, {
        ...before.learning,
        learned: false,
        mode: "standard",
        progress: 0,
        successesOverride: null,
      });
      assert.deepEqual(saved.masteryLearning, {
        mode: "standard",
        progress: 0,
        trainingBlocks: 2,
      });
      assert.equal(saved.automation.enabled, false);
      assert.deepEqual(saved.automation.damageTransform, before.automation.damageTransform);
      assert.deepEqual(saved.automation.empower, {
        enabled: true,
        damageTypes: ["fire", "cold"],
        costPerStep: 2,
      });
      assert.deepEqual(saved.automation.maintenance, {
        ...before.automation.maintenance,
        enabled: false,
      });
    });

    it("saves the weapon attack rows in order, with unchecked boxes as false", () => {
      const wa = "system.weaponAttack";
      const { system, ...rest } = submit(makeItem(), {
        [`${wa}.enabled`]: false,
        "weaponAttack-preset": "custom",
        "weaponAttack-extraAttacksText": "0|Second\n-5|Third",
        [`${wa}.suppressNaturalAttack`]: false,
        [`${wa}.damageParts.0.formula`]: "3",
        [`${wa}.damageParts.0.types`]: "cold, fire",
        [`${wa}.damageParts.2.formula`]: "1d4",
        [`${wa}.damageParts.2.types`]: "",
        [`${wa}.damageParts.3.formula`]: "",
        [`${wa}.damageParts.3.types`]: "",
      });
      assert.deepEqual(rest, {});
      assert.deepEqual(system, {
        weaponAttack: {
          enabled: false,
          suppressNaturalAttack: false,
          extraAttacks: [
            { formula: "0", name: "Second" },
            { formula: "-5", name: "Third" },
          ],
          damageParts: [
            { formula: "3", types: ["cold", "fire"] },
            { formula: "1d4", types: [] },
          ],
          nonCritDamageParts: [],
        },
      });
    });

    it("saves the active box, checked or not, and nothing beside it", () => {
      for (const active of [true, false]) {
        const item = makeItem({ system: { ...storedTechnique(), active: !active } });
        const changes = submit(item, { "system.active": active, "system.rank": 4 });
        assert.deepEqual(changes, { system: { active, rank: 4 } });
        const saved = mergeObject(structuredClone(item.system._source), changes.system);
        assert.deepEqual(saved, { ...storedTechnique(), active });
      }
    });

    it("shows the active box at the top of PF1e's changes tab", async () => {
      const { renderTemplate } = foundry.applications.handlebars;
      const context = { system: { active: true } };
      const placed = [];
      const sheet = open();
      sheet.drawn = { changes: { insertAdjacentHTML: (...args) => placed.push(args) } };
      foundry.applications.handlebars.renderTemplate = async (...args) => {
        assert.equal(args[1], context);
        return `drawn ${args[0].split("/").at(-1)}`;
      };
      try {
        assert.equal(await sheet._renderHTML(context, {}), sheet.drawn);
        assert.deepEqual(placed, [["afterbegin", "drawn active.hbs"]]);
        sheet.drawn = {};
        await sheet._renderHTML(context, {});
        assert.equal(placed.length, 1, "nothing is added when the tab is not redrawn");
      } finally {
        foundry.applications.handlebars.renderTemplate = renderTemplate;
      }
    });

    it("shows the whole weapon attack summary as its tooltip", async () => {
      const added = [];
      const node = () => ({ dataset: {}, after: (el) => added.push(el), prepend() {} });
      const row = { querySelector: node };
      const sheet = open();
      sheet.drawn = { details: { querySelector: node, querySelectorAll: () => [row] } };
      globalThis.document = { createElement: node };
      try {
        const weaponAttack = { enabled: true, label: "Melee weapon, <+2>, a long summary" };
        await sheet._renderHTML({ actionRows: { canUse: true, performHint: "", weaponAttack } });
      } finally {
        delete globalThis.document;
      }
      const summary = added.find((el) => el.className?.includes("weapon-attack-summary"));
      assert.equal(summary.textContent, "Melee weapon, <+2>, a long summary");
      assert.equal(summary.dataset.tooltipText, summary.textContent);
    });

    it("keeps descriptors it has no box for, and their three flags in step", () => {
      const field = (name) => `technique-descriptor.${name}`;
      const boxes = { [field("Fire")]: false, [field("Kinjutsu")]: true, [field("Water")]: false };
      assert.deepEqual(submit(makeItem(), { ...boxes, "system.rank": 4 }), {
        system: {
          rank: 4,
          descriptors: ["Paper", "Kinjutsu"],
          isHijutsu: false,
          isKinjutsu: true,
          isCombination: false,
        },
      });
      const unchanged = { [field("Fire")]: true, [field("Water")]: false, "system.rank": 4 };
      assert.deepEqual(submit(makeItem(), unchanged), { system: { rank: 4 } });
    });

    it("saves a prerequisite's minimum mastery on its own row, from 0 to 5", () => {
      const changes = submit(makeItem(), {
        "system.links.prerequisites.0.minimumMastery": 9,
        "system.links.prerequisites.1.minimumMastery": null,
      });
      const [first, second] = storedTechnique().links.prerequisites;
      assert.deepEqual(changes.system.links, {
        prerequisites: [{ ...first, minimumMastery: 5 }, second],
      });
    });

    it("lets only the GM ignore prerequisites", () => {
      const object = { "system.learning.ignorePrerequisites": true, "system.rank": 4 };
      assert.equal(submit(makeItem(), { ...object }).system.learning.ignorePrerequisites, true);
      game.user.isGM = false;
      assert.deepEqual(submit(makeItem(), { ...object }), { system: { rank: 4 } });
    });

    describe("prerequisites", () => {
      const dropOn = (tab) => ({ target: { closest: () => ({ dataset: { tab } }) } });
      const drop = async (sheet, tab, doc) => {
        globalThis.fromUuid = async () => doc;
        await sheet._onDropLink(dropOn(tab), { type: "Item", uuid: doc?.uuid });
      };
      const item = (uuid) => Object.assign(new Item(), { uuid, name: "New", img: "n.webp" });

      it("adds a dropped item as a row with its own ID", async () => {
        const sheet = open();
        await drop(sheet, "prerequisites", item("Item.new"));
        assert.deepEqual(sheet.item.updates, [
          {
            "system.links.prerequisites": [
              ...storedTechnique().links.prerequisites,
              { _id: "nnnnnnnn", uuid: "Item.new", name: "New", img: "n.webp" },
            ],
          },
        ]);
      });

      it("refuses itself, a repeated item and anything that is not an item", async () => {
        const sheet = open();
        await drop(sheet, "prerequisites", item("Item.self"));
        await drop(sheet, "prerequisites", item("Item.a"));
        assert.deepEqual(ui.warnings, []);
        await drop(sheet, "prerequisites", null);
        assert.deepEqual(ui.warnings, ["NarutoD20.Links.OnlyItems"]);
        assert.deepEqual(sheet.item.updates, []);
      });
    });

    it("hides window controls that would do nothing or be refused", () => {
      const actions = (item, options) => {
        const sheet = open(item, options);
        Object.defineProperty(sheet, "controls", {
          value: ["use", "card", "migrate", "configureSheet"].map((action) => ({ action })),
        });
        return sheet._getHeaderControls().map((control) => control.action);
      };
      assert.deepEqual(actions(makeItem()), ["card", "configureSheet"]);
      const owned = makeItem({ actor: { isOwner: true } });
      assert.deepEqual(actions(owned), ["use", "card", "configureSheet"]);
      const observed = makeItem({ actor: { isOwner: false } });
      assert.deepEqual(actions(observed), ["use", "configureSheet"]);
    });

    it("applies a weapon attack preset before the form is saved", () => {
      const form = fakeForm();
      const sheet = open();
      const target = { name: "weaponAttack-preset", value: "raite", form };
      sheet._onChangeForm({}, { target });
      assert.equal(form.fields["system.weaponAttack.filter"].value, "unarmedOnly");
      assert.ok(sheet.submitted);
    });
  });
}

function fakeForm() {
  const wa = "system.weaponAttack";
  const fields = {
    "weaponAttack-preset": { value: "raite" },
    "weaponAttack-extraAttacksText": { value: "0|Second" },
    [`${wa}.enabled`]: { type: "checkbox", checked: false },
    [`${wa}.filter`]: { value: "meleeWeapon" },
    [`${wa}.damageMode`]: { value: "add" },
    [`${wa}.held`]: { value: "twohanded" },
    [`${wa}.charge`]: { type: "checkbox", checked: true },
    [`${wa}.iteratives`]: { type: "checkbox", checked: false },
    [`${wa}.attackBonus`]: { value: "2" },
    [`${wa}.suppressNaturalAttack`]: { type: "checkbox", checked: true },
    [`${wa}.suppressAbilityDamage`]: { type: "checkbox", checked: false },
    [`${wa}.suppressDamageBonuses`]: { type: "checkbox", checked: false },
  };
  return { fields, elements: { namedItem: (name) => fields[name] ?? null } };
}

describe("weapon attack preset on the form", () => {
  const values = ({ fields }) =>
    Object.values(fields).map((field) => (field.type ? field.checked : field.value));

  it("sets the preset's fields and keeps the others", () => {
    const form = fakeForm();
    applyPresetToForm(form, "raite");
    assert.deepEqual(values(form), [
      "raite", "0|Second", true, "unarmedOnly", "replace", "twohanded",
      false, true, "2", true, false, false,
    ]); // prettier-ignore
  });

  it("changes nothing for the custom preset", () => {
    const form = fakeForm();
    applyPresetToForm(form, "custom");
    assert.deepEqual(values(form), values(fakeForm()));
  });
});

describe("choices on the sheet", () => {
  it("offers a stored value the list lacks, so saving does not blank it", () => {
    const choices = { "": "None", hp: "HP" };
    assert.deepEqual(withStoredChoice(choices, "chakraDamage"), {
      ...choices,
      chakraDamage: "chakraDamage",
    });
    assert.deepEqual(withStoredChoice(choices, "hp"), choices);
    assert.deepEqual(withStoredChoice(choices, undefined), choices);
  });

  it("names each descriptor box the way the form reads it", () => {
    const fire = buildDescriptorChoices(new Set(["Fire"])).find((d) => d.label === "Fire");
    assert.deepEqual(fire, { label: "Fire", name: "technique-descriptor.Fire", checked: true });
  });
});

describe("technique sheet templates", () => {
  const dir = new URL("../templates/item/technique-sheet/", import.meta.url);
  const text = Object.fromEntries(
    readdirSync(dir).map((file) => [file, readFileSync(new URL(file, dir), "utf8")]),
  );
  const fieldsIn = (...files) =>
    files.flatMap((file) => [...text[file].matchAll(/\bname="([^"{]+)"/g)].map(([, n]) => n));

  it("has every field that PF1e's templates do not provide", () => {
    const learning = ["progress", "successesOverride", "attemptsUsed", "failureInsight"];
    const group = (prefix, keys) => keys.map((key) => `${prefix}.${key}`);
    const expected = {
      "header.hbs": ["name", ...group("system", ["discipline", "rank", "complexity"])],
      "sidebar.hbs": [
        ...group("system.learning", ["learned", "ignorePrerequisites", ...learning]),
        "system.learning.actionPointBonus",
        "system.mastery",
        ...group("system.masteryLearning", [...learning, "actionPointBonus"]),
        "system.chakraCost",
      ],
      "details.hbs": ["system.chakraResistance"],
      "active.hbs": ["system.active"],
      "weapon-attack.hbs": [
        ...group("system.weaponAttack", ["enabled", "filter", "damageMode", "held", "charge"]),
        ...group("system.weaponAttack", ["attackBonus", "iteratives", "suppressNaturalAttack"]),
        ...group("system.weaponAttack", ["suppressAbilityDamage", "suppressDamageBonuses"]),
        "weaponAttack-preset",
        "weaponAttack-extraAttacksText",
      ],
      "automation.hbs": [
        ...group("system.automation", ["enabled", "dispelCheck", "skillCheck", "targetMode"]),
        ...group("system.automation.empower", ["enabled", "mode", "costPerStep"]),
        ...group("system.automation.empower", ["formulaPerStep", "damageTypes"]),
        ...group("system.automation.empower", ["maxStepsFormula", "performIncreaseEvery"]),
        "system.automation.empower.performIncreaseAmount",
        ...group("system.automation.maintenance", ["enabled", "resource", "cost", "policy"]),
        ...group("system.automation.maintenance", ["interval", "waiver", "waiverStep"]),
        ...group("system.automation.maintenance", ["freeRounds", "choice", "element"]),
        ...group("system.automation.maintenance", ["allowStanceStacking", "elementDoubleStep"]),
      ],
    };
    for (const [file, names] of Object.entries(expected)) {
      assert.deepEqual(fieldsIn(file).sort(), names.sort(), file);
    }
  });

  it("wires every click to an action, and none to a class", () => {
    const source = readFileSync("scripts/features/techniques/sheet.mjs", "utf8");
    const pf1Actions = ["editImage"];
    const cited = Object.values(text).flatMap((t) =>
      [...t.matchAll(/data-action="(\w+)"/g)].map(([, action]) => action),
    );
    assert.ok(cited.length > 5);
    for (const action of cited) {
      if (!pf1Actions.includes(action)) assert.match(source, new RegExp(`\\b${action}: `), action);
    }
  });
});
