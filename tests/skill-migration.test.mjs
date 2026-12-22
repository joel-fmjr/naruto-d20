import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import { runModuleMigrations } from "../scripts/migrations/index.mjs";
import { planChangeTargets, planSkillMigration } from "../scripts/migrations/skills.mjs";
import { countPending } from "../scripts/migrations/verify.mjs";

const packSkill = (identifier, name, ability, extra = {}) => ({
  name,
  type: "skill",
  img: `icons/${identifier}.webp`,
  // What toObject() returns: PF1e fills in its defaults, rank included.
  system: {
    rank: 0,
    identifier,
    ability,
    acp: false,
    rt: false,
    sets: ["adventure"],
    custom: false,
    subskills: false,
    ...extra,
  },
});
const PACK = [
  packSkill("ckc", "Chakra Control", "wis"),
  packSkill("nin", "Ninjutsu", "int"),
  packSkill("athletics", "Athletics", "str", { acp: true, reference: "Compendium.pf1.rules.X" }),
];
const owned = (_id, identifier, rank = 0, extra = {}) => ({
  _id,
  name: extra.name ?? identifier,
  img: "icons/svg/light.svg",
  type: "skill",
  system: { identifier, rank, ability: extra.ability, custom: true },
});
const clone = (value) => JSON.parse(JSON.stringify(value));

/** Apply a plan to plain item data, the way Foundry would. */
function applyPlan(items, plan) {
  const next = clone(items).filter((i) => !plan.delete.includes(i._id));
  for (const { _id, system, ...rest } of plan.update) {
    const item = next.find((i) => i._id === _id);
    Object.assign(item, rest);
    Object.assign(item.system, system);
  }
  plan.create.forEach((data, i) => next.push({ _id: `new${i}-${data.name}`, ...clone(data) }));
  return next;
}

describe("planSkillMigration", () => {
  it("names a converted skill and keeps its ranks and ability", () => {
    const items = [owned("a", "nin", 7, { ability: "wis" })];
    const result = applyPlan(items, planSkillMigration(items, PACK, { hasChakra: true }));
    const nin = result.find((i) => i.system.identifier === "nin");
    assert.equal(nin.name, "Ninjutsu");
    assert.equal(nin.img, "icons/nin.webp");
    assert.equal(nin.system.rank, 7);
    assert.equal(nin.system.ability, "wis");
    assert.equal(nin.system.custom, false);
  });

  it("fills in a missing ability", () => {
    const items = [owned("a", "nin", 1)];
    const result = applyPlan(items, planSkillMigration(items, PACK, { hasChakra: true }));
    assert.equal(result[0].system.ability, "int");
  });

  it("turns ath into native athletics with its ranks", () => {
    const items = [owned("a", "ath", 5)];
    const [skill] = applyPlan(items, planSkillMigration(items, PACK, { hasChakra: false }));
    assert.equal(skill.name, "Athletics");
    assert.deepEqual(
      [skill.system.identifier, skill.system.rank, skill.system.acp, skill.system.reference],
      ["athletics", 5, true, "Compendium.pf1.rules.X"],
    );
  });

  it("merges ath into an existing athletics, keeping the higher rank", () => {
    const items = [owned("a", "ath", 5), owned("b", "athletics", 2, { name: "Athletics" })];
    const result = applyPlan(items, planSkillMigration(items, PACK, { hasChakra: false }));
    assert.deepEqual(
      result.map((i) => [i._id, i.system.rank]),
      [["b", 5]],
    );
  });

  it("merges a token's own skill with the one inherited from its actor", () => {
    for (const items of [
      [owned("own", "gnj", 6), owned("base", "gnj", 0, { name: "Genjutsu" })],
      [owned("base", "gnj", 0, { name: "Genjutsu" }), owned("own", "gnj", 6)],
    ]) {
      const pack = [packSkill("gnj", "Genjutsu", "cha")];
      const result = applyPlan(items, planSkillMigration(items, pack, { hasChakra: true }));
      assert.deepEqual(
        result.map((i) => [i._id, i.name, i.system.rank]),
        [["base", "Genjutsu", 6]],
      );
    }
  });

  it("adds missing skills only to actors with chakra", () => {
    assert.equal(planSkillMigration([], PACK, { hasChakra: true }).create.length, 3);
    assert.equal(planSkillMigration([], PACK, { hasChakra: false }).create.length, 0);
  });

  it("changes nothing the second time", () => {
    const items = [owned("a", "nin", 7), owned("b", "ath", 5)];
    const once = applyPlan(items, planSkillMigration(items, PACK, { hasChakra: true }));
    assert.deepEqual(planSkillMigration(once, PACK, { hasChakra: true }), {
      create: [],
      update: [],
      delete: [],
    });
  });

  it("ignores other skills and names the user chose", () => {
    const items = [
      owned("a", "acrobatics", 3, { name: "Acrobatics" }),
      owned("b", "nin", 3, { name: "My Ninjutsu" }),
    ];
    const plan = planSkillMigration(items, PACK, { hasChakra: false });
    assert.deepEqual(plan, { create: [], update: [], delete: [] });
  });
});

describe("planChangeTargets", () => {
  it("retargets ath changes and notes only", () => {
    assert.deepEqual(
      planChangeTargets({
        changes: { c1: { target: "skill.ath" }, c2: { target: "skill.acrobatics" } },
        contextNotes: { n1: { target: "skill.ath" } },
      }),
      {
        "system.changes.c1.target": "skill.athletics",
        "system.contextNotes.n1.target": "skill.athletics",
      },
    );
  });

  it("returns null when there is nothing to change", () => {
    assert.equal(planChangeTargets({ changes: { c: { target: "ac" } } }), null);
    assert.equal(planChangeTargets({}), null);
  });
});

describe("countPending", () => {
  it("counts unmigrated documents but not techniques", () => {
    const result = countPending([
      { name: "Old", type: "npc", system: { _pending: { skills: {} } } },
      { name: "New", type: "npc", system: { _pending: {} } },
      { name: "Clean", type: "feat", system: {} },
      { name: "Jutsu", type: "naruto-d20.technique", system: { _pending: { actions: true } } },
    ]);
    assert.deepEqual(result, { count: 1, names: ["Old"] });
  });
});

describe("runModuleMigrations", () => {
  const originals = {};
  let settings, warnings, writes;

  const makeActor = (id, items = [], { fail = false, pending = null } = {}) => {
    const actor = {
      id,
      uuid: `Actor.${id}`,
      name: id,
      type: "character",
      flags: {},
      system: { _pending: pending ?? {} },
      items: [],
      async createEmbeddedDocuments(_type, data) {
        if (fail) throw new Error("denied");
        writes++;
        for (const d of data)
          this.items.push(makeItem({ _id: `${id}-${this.items.length}`, ...clone(d) }));
      },
      async updateEmbeddedDocuments(_type, updates) {
        writes++;
        for (const { _id, system, ...rest } of updates) {
          const item = this.items.find((i) => i.id === _id);
          Object.assign(item, rest);
          Object.assign(item.system, system);
        }
      },
      async deleteEmbeddedDocuments(_type, ids) {
        writes++;
        this.items = this.items.filter((i) => !ids.includes(i.id));
      },
    };
    actor.items = items.map(makeItem);
    return actor;
  };
  const makeItem = (data) => ({
    ...clone(data),
    id: data._id,
    uuid: `Item.${data._id}`,
    toObject() {
      return clone({
        _id: this.id,
        name: this.name,
        img: this.img,
        type: this.type,
        system: this.system,
      });
    },
  });
  const makeGame = (actors, { isActiveGM = true, scenes = [] } = {}) => ({
    user: { isActiveGM, isGM: isActiveGM },
    actors,
    items: Object.assign([], { fromCompendium: (doc) => clone(doc) }),
    scenes,
    packs: new Map([["naruto-d20.skills", { getDocuments: async () => PACK }]]),
    i18n: { format: (key, data) => `${key} ${data.count}`, localize: (key) => key },
    settings: {
      get: (scope, key) => settings[`${scope}.${key}`],
      set: async (scope, key, value) => {
        settings[`${scope}.${key}`] = value;
      },
    },
  });

  let originalError, originalWarn;
  beforeEach(() => {
    for (const key of ["game", "ui", "_del"]) originals[key] = globalThis[key];
    originalError = console.error;
    originalWarn = console.warn;
    console.error = () => {};
    console.warn = () => {};
    globalThis._del = "DELETE";
    warnings = [];
    writes = 0;
    settings = {
      "naruto-d20.migrationVersion": 0,
      "naruto-d20.maintenanceMigrationVersion": 3,
      "pf1.skills": {
        packs: new Set(["pf1.skills-core"]),
        toObject: () => ({
          packs: ["pf1.skills-core"],
          background: true,
          consolidated: false,
          sets: false,
        }),
      },
    };
    globalThis.ui = {
      notifications: { warn: (message, options) => warnings.push({ message, options }) },
    };
  });
  afterEach(() => {
    console.error = originalError;
    console.warn = originalWarn;
    for (const [key, value] of Object.entries(originals)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  });

  it("migrates actors, adds our skill pack and records the version", async () => {
    const actor = makeActor("a", [owned("s1", "nin", 7)]);
    globalThis.game = makeGame([actor]);
    await runModuleMigrations();
    assert.equal(actor.items.find((i) => i.system.identifier === "nin").name, "Ninjutsu");
    assert.equal(actor.items.length, 3);
    assert.deepEqual(settings["pf1.skills"], {
      packs: ["pf1.skills-core", "naruto-d20.skills"],
      background: true,
      consolidated: false,
      sets: false,
    });
    assert.equal(settings["naruto-d20.migrationVersion"], 1);
    assert.deepEqual(warnings, []);
  });

  it("clears PF1e's empty charge marker, which blocks edits to world items", async () => {
    const updates = [];
    const makeWorldItem = (name, _pending) => ({
      name,
      type: "feat",
      system: { _pending, changes: {} },
      toObject: () => ({ system: { changes: {} } }),
      async update(data) {
        updates.push([name, data]);
        this.system._pending = undefined;
      },
    });
    globalThis.game = makeGame([]);
    game.items.push(makeWorldItem("empty", { charges: [] }), makeWorldItem("clean", undefined));
    await runModuleMigrations();
    assert.deepEqual(updates, [["empty", { "system._pending": "DELETE" }]]);
    assert.equal(settings["naruto-d20.migrationVersion"], 1);

    settings["naruto-d20.migrationVersion"] = 0;
    updates.length = 0;
    game.items.push(makeWorldItem("linked", { charges: [{ uuid: ".Item.x" }] }));
    await runModuleMigrations();
    assert.deepEqual(updates, []);
    assert.equal(settings["naruto-d20.migrationVersion"], 0);
  });

  it("does not bring back a skill deleted after the migration", async () => {
    const actor = makeActor("a");
    globalThis.game = makeGame([actor]);
    await runModuleMigrations();
    actor.items = [];
    await runModuleMigrations();
    assert.equal(actor.items.length, 0);
  });

  it("migrates the rest, warns and stays unfinished when one actor fails", async () => {
    const actors = [makeActor("a"), makeActor("b", [], { fail: true }), makeActor("c")];
    globalThis.game = makeGame(actors);
    await runModuleMigrations();
    assert.deepEqual(
      actors.map((a) => a.items.length),
      [3, 0, 3],
    );
    assert.equal(settings["naruto-d20.migrationVersion"], 0);
    assert.equal(warnings.length, 1);
    assert.equal(warnings[0].options.permanent, true);
  });

  it("finishes an interrupted run without duplicating skills", async () => {
    const actor = makeActor("a");
    globalThis.game = makeGame([actor, makeActor("b", [], { fail: true })]);
    await runModuleMigrations();
    await runModuleMigrations();
    assert.equal(actor.items.length, 3);
  });

  it("warns and leaves an actor PF1e never migrated untouched", async () => {
    const actor = makeActor("old", [], { pending: { skills: { nin: { rank: 3 } } } });
    globalThis.game = makeGame([actor]);
    await runModuleMigrations();
    assert.equal(writes, 0);
    assert.equal(settings["naruto-d20.migrationVersion"], 0);
    assert.match(warnings[0].message, /1$/);
  });

  it("migrates unlinked tokens but not linked ones twice", async () => {
    const base = makeActor("base");
    const token = makeActor("token");
    const scenes = [
      {
        tokens: [
          { actorLink: false, actor: token },
          { actorLink: true, actor: base },
        ],
      },
    ];
    globalThis.game = makeGame([base], { scenes });
    await runModuleMigrations();
    assert.equal(token.items.length, 3);
    assert.equal(base.items.length, 3);
  });

  it("does nothing for players", async () => {
    const actor = makeActor("a");
    globalThis.game = makeGame([actor], { isActiveGM: false });
    await runModuleMigrations();
    assert.equal(writes, 0);
    assert.equal(settings["naruto-d20.migrationVersion"], 0);
  });
});
