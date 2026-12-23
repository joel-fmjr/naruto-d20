import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import { runModuleMigrations } from "../scripts/migrations/index.mjs";
import { planSkillReferences, planSkillMigration } from "../scripts/migrations/skills.mjs";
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
// What PF1e 12.1 makes of a v11 skill it does not know.
const owned = (_id, identifier, rank = 0, { name = identifier, ...system } = {}) => ({
  _id,
  name,
  img: "icons/svg/light.svg",
  type: "skill",
  system: {
    identifier,
    rank,
    acp: false,
    rt: false,
    sets: ["adventure"],
    custom: true,
    subskills: false,
    ...system,
  },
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

  it("changes only what PF1e could not know, and nothing else", () => {
    const before = owned("a", "tai", 7, {
      name: "Taijutsu",
      ability: "dex",
      acp: true,
      rt: true,
      sets: ["background"],
    });
    const pack = [packSkill("tai", "Taijutsu", "str")];
    const [after] = applyPlan([before], planSkillMigration([before], pack, { hasChakra: true }));
    assert.deepEqual(after, {
      ...before,
      img: "icons/tai.webp",
      system: { ...before.system, custom: false },
    });
  });

  it("leaves subskills alone, even with a discipline's ID", () => {
    const perform = owned("p", "athletics", 2, { name: "Dance", grouping: "perform" });
    const lore = owned("l", "nin", 1, { name: "Ninja", grouping: "lore" });
    const items = [owned("a", "ath", 8), perform, lore];
    const result = applyPlan(items, planSkillMigration(items, PACK, { hasChakra: true }));
    assert.deepEqual(
      result.filter((i) => ["p", "l"].includes(i._id)),
      [perform, lore],
    );
    assert.equal(result.find((i) => i._id === "a").system.rank, 8);
    assert.ok(result.some((i) => i.name === "Ninjutsu" && !i.system.grouping));
  });

  it("keeps the whole skill with the higher rank when ath and athletics both exist", () => {
    const items = [
      owned("a", "ath", 5, { ability: "con" }),
      owned("b", "athletics", 2, { name: "Athletics", custom: false }),
    ];
    const [skill, ...rest] = applyPlan(
      items,
      planSkillMigration(items, PACK, { hasChakra: false }),
    );
    assert.deepEqual(rest, []);
    assert.deepEqual(
      [skill._id, skill.name, skill.system.identifier, skill.system.rank, skill.system.ability],
      ["a", "Athletics", "athletics", 5, "con"],
    );
  });

  it("lets a token's own skill win over the one it inherits, even at a lower rank", () => {
    const pack = [packSkill("gnj", "Genjutsu", "cha")];
    const base = owned("base", "gnj", 7, { name: "Genjutsu", ability: "cha", custom: false });
    const own = owned("own", "gnj", 3, { ability: "wis" });
    for (const items of [
      [own, base],
      [base, own],
    ]) {
      const options = { hasChakra: true, inherited: new Set(["base"]) };
      const result = applyPlan(items, planSkillMigration(items, pack, options));
      assert.deepEqual(
        result.map((i) => [i._id, i.name, i.system.rank, i.system.ability]),
        [["own", "Genjutsu", 3, "wis"]],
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
      owned("a", "acrobatics", 3, { name: "Acrobatics", custom: false }),
      owned("b", "nin", 3, { name: "My Ninjutsu", custom: false }),
    ];
    const plan = planSkillMigration(items, PACK, { hasChakra: false });
    assert.deepEqual(plan, { create: [], update: [], delete: [] });
  });
});

describe("planSkillReferences", () => {
  it("retargets ath changes and notes only", () => {
    assert.deepEqual(
      planSkillReferences({
        changes: { c1: { target: "skill.ath" }, c2: { target: "skill.acrobatics" } },
        contextNotes: { n1: { target: "skill.ath" } },
      }),
      {
        "system.changes.c1.target": "skill.athletics",
        "system.contextNotes.n1.target": "skill.athletics",
      },
    );
  });

  it("keeps Athletics a class skill and its ranks readable in formulas", () => {
    assert.deepEqual(
      planSkillReferences({
        classSkills: ["ath", "climb", "athletics"],
        changes: { c1: { target: "ac", formula: "@skills.ath.rank + @skills.athx.rank" } },
      }),
      {
        "system.classSkills": ["athletics", "climb"],
        "system.changes.c1.formula": "@skills.athletics.rank + @skills.athx.rank",
      },
    );
  });

  it("retargets every v11 skill, which PF1e forgets on the items of unlinked tokens", () => {
    assert.deepEqual(
      planSkillReferences({
        classSkills: ["dip", "nin", "kpl"],
        changes: {
          c1: { target: "skill.acr" },
          c2: { target: "skill.crf.alchemy" },
          c3: { target: "skill.nin" },
          c4: { target: "ac" },
        },
        contextNotes: { n1: { target: "skill.kpl" } },
      }),
      {
        "system.changes.c1.target": "skill.acrobatics",
        "system.changes.c2.target": "skill.craft.alchemy",
        "system.contextNotes.n1.target": "skill.knowledge.planes",
        "system.classSkills": ["diplomacy", "nin", "knowledge.planes"],
      },
    );
  });

  it("points at a custom skill's new ID when PF1e did not accept the old one", () => {
    assert.deepEqual(
      planSkillReferences({
        classSkills: ["profession.Ninja"],
        changes: {
          c1: { target: "skill.profession.Ninja" },
          c2: { target: "skill.Clã Lore" },
          c3: { target: "skill.profession.professionSmith" },
        },
        contextNotes: { n1: { target: "skill.pro.Ninja" } },
      }),
      {
        "system.changes.c1.target": "skill.profession.ninja",
        "system.changes.c2.target": "skill.claLore",
        "system.contextNotes.n1.target": "skill.profession.ninja",
        "system.classSkills": ["profession.ninja"],
      },
    );
  });

  it("returns null when there is nothing to change", () => {
    assert.equal(planSkillReferences({ changes: { c: { target: "ac" } } }), null);
    assert.equal(planSkillReferences({}), null);
  });
});

describe("countPending", () => {
  it("counts unmigrated documents, techniques included", () => {
    const result = countPending([
      { name: "Old", type: "npc", system: { _pending: { skills: {} } } },
      { name: "New", type: "npc", system: { _pending: {} } },
      { name: "Clean", type: "feat", system: {} },
      { name: "Jutsu", type: "naruto-d20.technique", system: { _pending: { actions: true } } },
    ]);
    assert.deepEqual(result, { count: 2, names: ["Old", "Jutsu"] });
  });
});

describe("runModuleMigrations", () => {
  const originals = {};
  let settings, warnings, writes;

  const skillSettings = (overrides = {}) => {
    const data = {
      packs: ["pf1.skills-core"],
      background: false,
      consolidated: false,
      sets: false,
      ...overrides,
    };
    return { toObject: () => clone(data) };
  };
  const makeActor = (id, items = [], { fail = false, pending = null } = {}) => {
    const actor = {
      id,
      documentName: "Actor",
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
  const makePack = (packageType, type, documents, locked = false) => ({
    locked,
    metadata: { packageType, type, label: `${type} pack` },
    getDocuments: async () => documents,
  });
  const makeGame = (actors, { isActiveGM = true, scenes = [], packs = [] } = {}) => ({
    user: { isActiveGM, isGM: isActiveGM },
    actors,
    items: Object.assign([], { fromCompendium: (doc) => clone(doc) }),
    scenes,
    packs: new Map([["naruto-d20.skills", makePack("module", "Item", PACK)], ...packs]),
    i18n: { format: (key, data) => `${key} ${data.count ?? data.packs}`, localize: (key) => key },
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
      "pf1.skills": skillSettings(),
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
      background: false,
      consolidated: false,
      sets: false,
    });
    assert.equal(settings["naruto-d20.migrationVersion"], 2);
    assert.deepEqual(warnings, []);
  });

  it("fills the Background tab PF1e's migration leaves empty", async () => {
    settings["pf1.skills"] = skillSettings({ background: true });
    globalThis.game = makeGame([]);
    await runModuleMigrations();
    assert.deepEqual(settings["pf1.skills"], {
      packs: ["pf1.skills-core", "pf1.skills-background", "naruto-d20.skills"],
      background: true,
      consolidated: false,
      sets: true,
    });
  });

  it("keeps the GM's skill sets choice in worlds migrated before", async () => {
    settings["naruto-d20.migrationVersion"] = 1;
    const chosen = skillSettings({
      packs: ["pf1.skills-core", "naruto-d20.skills"],
      background: true,
    });
    settings["pf1.skills"] = chosen;
    globalThis.game = makeGame([]);
    await runModuleMigrations();
    assert.equal(settings["pf1.skills"], chosen);
  });

  it("clears PF1e's empty charge marker, which blocks edits to world items", async () => {
    const updates = [];
    const makeWorldItem = (name, _pending) => ({
      documentName: "Item",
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
    assert.equal(settings["naruto-d20.migrationVersion"], 2);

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

  it("lets a token keep its own skill over the inherited one", async () => {
    const base = makeActor("base", [owned("inh", "nin", 7, { name: "Ninjutsu", custom: false })]);
    const token = makeActor("token", [
      owned("inh", "nin", 7, { name: "Ninjutsu", custom: false }),
      owned("own", "nin", 3),
    ]);
    const scenes = [{ tokens: [{ actorLink: false, actor: token, baseActor: base }] }];
    globalThis.game = makeGame([base], { scenes });
    await runModuleMigrations();
    const own = token.items.filter((i) => i.system.identifier === "nin");
    assert.deepEqual(
      own.map((i) => [i.id, i.system.rank]),
      [["own", 3]],
    );
  });

  it("migrates unlocked world compendia and names the locked ones", async () => {
    const unlocked = makeActor("packed", [owned("s", "ath", 4)]);
    const locked = makeActor("locked", [owned("s", "ath", 4)]);
    const other = makeActor("other", [owned("s", "ath", 4)]);
    const packs = [
      ["world.a", makePack("world", "Actor", [unlocked])],
      ["world.b", makePack("world", "Actor", [locked], true)],
      ["world.c", makePack("world", "JournalEntry", [], true)],
      ["someone.d", makePack("module", "Actor", [other])],
    ];
    globalThis.game = makeGame([], { packs });
    await runModuleMigrations();
    assert.ok(unlocked.items.some((i) => i.system.identifier === "athletics"));
    for (const actor of [locked, other]) assert.equal(actor.items[0].system.identifier, "ath");
    assert.equal(settings["naruto-d20.migrationVersion"], 2);
    assert.deepEqual(
      warnings.map((w) => w.message),
      ["NarutoD20.Migration.LockedPacks Actor pack"],
    );
  });

  it("does nothing for players", async () => {
    const actor = makeActor("a");
    globalThis.game = makeGame([actor], { isActiveGM: false });
    await runModuleMigrations();
    assert.equal(writes, 0);
    assert.equal(settings["naruto-d20.migrationVersion"], 0);
  });
});
