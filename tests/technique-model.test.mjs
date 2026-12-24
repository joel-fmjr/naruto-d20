import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, it } from "node:test";

import { createTechniqueDataModel } from "../scripts/features/techniques/model.mjs";
import { buildAutomationChoices } from "../scripts/features/techniques/sheet-context.mjs";
import { ForcedReplacement, installFakePf1, PF1_FIELDS, PF1_USES } from "./support/fake-pf1-model.mjs";

const loadFixture = (name) =>
  JSON.parse(readFileSync(new URL(`./fixtures/v11/technique-${name}.json`, import.meta.url)));

describe("TechniqueDataModel", () => {
  let fake, Model;
  beforeEach(() => {
    fake = installFakePf1();
    Model = createTechniqueDataModel();
  });
  afterEach(() => fake.restore());

  const makeModel = (data = {}, parent = {}) =>
    Object.assign(new Model(), { parent }, { rank: 1, complexity: "E-Class", ...data });

  describe("schema", () => {
    it("takes every field PF1e provides from PF1e, except the links it extends", () => {
      const schema = Model.defineSchema();
      const { links, ...provided } = PF1_FIELDS;
      for (const [key, marker] of Object.entries(provided)) assert.equal(schema[key], marker, key);
      assert.equal(schema.uses, PF1_USES);
    });

    it("offers every upkeep option of the model on the sheet, with a translated name", (t) => {
      const lang = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url)));
      const localize = (key) => key.split(".").reduce((node, part) => node?.[part], lang);
      const { game } = globalThis;
      globalThis.game = { i18n: { localize } };
      t.after(() => (globalThis.game = game));

      const { maintenance } = Model.defineSchema().automation.fields;
      for (const [field, offered] of Object.entries(buildAutomationChoices({}).maintenance)) {
        assert.deepEqual(Object.keys(offered), maintenance.fields[field].options.choices, field);
        for (const label of Object.values(offered)) assert.equal(typeof label, "string", field);
      }
    });

    it("keeps every Naruto field of a stored v11 technique", () => {
      const schema = Model.defineSchema();
      for (const name of ["simple", "prerequisite", "weapon-attack"]) {
        for (const key of Object.keys(loadFixture(name).system)) assert.ok(key in schema, key);
      }
      for (const key of ["subtype", "mastery", "learning", "masteryLearning", "active"]) {
        assert.ok(key in schema, key);
      }
    });

    it("keeps the minimum mastery of prerequisites next to PF1e's links", () => {
      const { links } = Model.defineSchema();
      assert.deepEqual(Object.keys(links.fields), ["prerequisites", "supplements", "children"]);
      assert.equal(links.fields.supplements.element.model, fake.LinkModel);
      assert.deepEqual(Object.keys(links.fields.prerequisites.element.fields), [
        "_id",
        "uuid",
        "name",
        "img",
        "minimumMastery",
      ]);
    });
  });

  describe("migrateData", () => {
    it("hands PF1e records that kept their action IDs", () => {
      const { system } = loadFixture("simple");
      const [{ _id: id }] = system.actions;
      const result = Model.migrateData(system);
      assert.equal(result, system);
      assert.deepEqual(Object.keys(fake.seen[0].actions), [id]);
      assert.equal(fake.seen[0]._pending.actions, true);
    });

    it("adds nothing to a partial update", () => {
      assert.deepEqual(Model.migrateData({ mastery: 3 }), { mastery: 3 });
    });

    it("still turns the oldest maintenance and description formats into today's", () => {
      const result = Model.migrateData({
        description: "<p>Text</p>",
        automation: { stanceUpkeep: true, upkeepFormula: "2" },
      });
      assert.equal(result.description.value, "<p>Text</p>");
      assert.equal(result.automation.maintenance.cost, "2");
      assert.ok(!("stanceUpkeep" in result.automation));
    });
  });

  describe("creation", () => {
    const create = async (_pending) => {
      const updates = [];
      const model = makeModel({ _pending }, { updateSource: (data) => updates.push(data) });
      await model._preCreate({}, {}, {});
      return updates;
    };

    it("saves a technique made from old data as finished", async () => {
      assert.deepEqual(await create({ actions: true }), [{ system: { _pending: "DELETE" } }]);
    });

    it("leaves a technique made from current data alone", async () => {
      assert.deepEqual(await create(undefined), []);
      assert.deepEqual(await create({}), []);
    });
  });

  // Techniques that arrive inside an imported actor or scene are never created
  // or migrated on their own, so their conversion is saved by the first edit.
  describe("editing", () => {
    const makeItem = (system) => ({
      type: "naruto-d20.technique",
      system,
      clone() {
        return makeItem(structuredClone(system));
      },
      updateSource({ system: changes }) {
        Object.assign(system, changes);
      },
      toObject: () => ({ system: structuredClone(system) }),
    });
    const edit = async (system, changed) => {
      const allowed = await makeModel(system, makeItem(system))._preUpdate(changed, {}, {});
      return { allowed: allowed ?? true, changed };
    };
    const actions = { a1: { name: "Use" } };

    it("saves the whole converted technique along with the first edit", async () => {
      const system = { mastery: 0, actions, _pending: { actions: true } };
      const { allowed, changed } = await edit(system, { system: { mastery: 2 } });
      assert.equal(allowed, true);
      assert.ok(changed.system instanceof ForcedReplacement);
      assert.deepEqual(changed.system.value, { mastery: 2, actions });
      assert.equal(system.mastery, 0, "the technique itself waits for the server");
    });

    it("leaves every other update as it was", async () => {
      const saved = await edit({ actions }, { system: { mastery: 2 } });
      assert.deepEqual(saved, { allowed: true, changed: { system: { mastery: 2 } } });

      const pending = { actions, _pending: { actions: true } };
      const renamed = await edit(pending, { name: "New" });
      assert.deepEqual(renamed, { allowed: true, changed: { name: "New" } });

      const system = new ForcedReplacement({ mastery: 5 });
      const replaced = await edit(pending, { system });
      assert.equal(replaced.changed.system, system);
    });
  });

  it("keeps descriptors readable as a set", () => {
    const model = makeModel({ descriptors: new Set(["Fire"]), isHijutsu: true });
    model.prepareBaseData();
    assert.ok(model.descriptors instanceof Set);
    assert.deepEqual([...model.descriptors], ["Fire", "Hijutsu"]);
  });

  it("gives PF1e's item sheet the copy of the descriptors it asks for", () => {
    const model = makeModel({ descriptors: new Set(["Fire"]) });
    model.prepareBaseData();
    assert.deepEqual(model.descriptors.clone({ sheet: true }), new Set(["Fire"]));
    assert.deepEqual(Object.keys(model.descriptors), []);
  });

  it("prepares a technique that has no actions", () => {
    const model = makeModel();
    model.prepareBaseData();
    assert.deepEqual(model.actions, {});
    assert.deepEqual(model.links.prerequisites, []);
    assert.equal(model.derived.performDC, 11);
  });

  it("applies its bonuses only while active, but can be used either way", async () => {
    const updates = [];
    const model = makeModel({ active: false }, { update: async (...args) => updates.push(args) });
    assert.equal(model.isActive, false);
    assert.equal(model.canUse, true);
    await model.setActive(true, { render: false });
    assert.deepEqual(updates, [[{ "system.active": true }, { render: false }]]);
    model.active = true;
    assert.equal(model.isActive, true);
  });

  describe("chat", () => {
    const technique = (data) => {
      const model = makeModel({ discipline: "Ninjutsu", ...data });
      model.parent = { system: model };
      return model;
    };

    it("puts the stat block before the description", async () => {
      const model = technique();
      assert.equal(await model.getDescription(), "<header>false</header><section>body</section>");
      assert.equal(
        await model.getDescription({ body: false, chatcard: true }),
        "<header>true</header>",
      );
      assert.equal(await model.getDescription({ header: false }), "<section>body</section>");
    });

    it("lists chakra resistance among the properties", async () => {
      const texts = async (data) =>
        (await technique(data).getChatData()).properties[0].value.map((p) => p.text);
      assert.deepEqual(await texts({ chakraResistance: true }), [
        "Standard",
        "NarutoD20.Technique.ChakraResistance.Label",
      ]);
      assert.deepEqual(await texts({ chakraResistance: false }), ["Standard"]);
    });
  });
});
