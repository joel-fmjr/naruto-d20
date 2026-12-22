import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import { runModuleMigrations } from "../scripts/migrations/index.mjs";
import { planTechniqueUpdate } from "../scripts/migrations/techniques.mjs";

const TECHNIQUE = "naruto-d20.technique";
const clone = (value) => JSON.parse(JSON.stringify(value));

class Replacement {
  constructor(value) {
    this.value = value;
  }
}
const isPending = (item) => Object.keys(item.system._pending ?? {}).length > 0;

/** An item that, like PF1e's, silently refuses partial updates while conversions are unsaved. */
function makeItem(id, { type = TECHNIQUE, pending = true, system = {}, flags = {} } = {}) {
  return {
    id,
    documentName: "Item",
    name: id,
    type,
    flags,
    system: {
      actions: { action1: { name: "Use", sort: 0 } },
      changes: {},
      ...clone(system),
      ...(pending ? { _pending: { actions: true } } : {}),
    },
    refused: 0,
    toObject() {
      return clone({ _id: id, name: this.name, type, system: this.system });
    },
    apply(update) {
      if (update.system instanceof Replacement) this.system = clone(update.system.value);
      else if (isPending(this)) this.refused++;
      else (this.partial ??= []).push(update);
    },
    async update(update) {
      this.apply(update);
    },
  };
}

function makeActor(id, items, { fail = false } = {}) {
  return {
    id,
    documentName: "Actor",
    uuid: `Actor.${id}`,
    name: id,
    type: "character",
    flags: { "naruto-d20": { hasChakra: false } },
    system: {},
    items,
    fail,
    updated: [],
    async updateEmbeddedDocuments(_type, updates) {
      if (this.fail) throw new Error("denied");
      for (const update of updates) {
        this.updated.push(update._id);
        this.items.find((item) => item.id === update._id).apply(update);
      }
    },
  };
}

describe("technique migration", () => {
  const originals = {};
  let settings, warnings;
  beforeEach(() => {
    for (const key of ["game", "ui", "foundry", "_del", "_replace"])
      originals[key] = globalThis[key];
    originals.error = console.error;
    originals.warn = console.warn;
    console.error = () => {};
    console.warn = () => {};
    globalThis._del = "DELETE";
    globalThis._replace = (value) => new Replacement(value);
    globalThis.foundry = {
      utils: {
        setProperty: (object, path, value) => {
          const keys = path.split(".");
          const last = keys.pop();
          keys.reduce((node, key) => node[key], object)[last] = value;
        },
      },
    };
    warnings = [];
    globalThis.ui = { notifications: { warn: (message) => warnings.push(message) } };
    settings = {
      "naruto-d20.migrationVersion": 1,
      "naruto-d20.maintenanceMigrationVersion": 3,
    };
  });
  afterEach(() => {
    console.error = originals.error;
    console.warn = originals.warn;
    for (const key of ["game", "ui", "foundry", "_del", "_replace"]) {
      if (originals[key] === undefined) delete globalThis[key];
      else globalThis[key] = originals[key];
    }
  });

  const makeGame = ({ actors = [], items = [], scenes = [], packs = [] } = {}) => ({
    user: { isActiveGM: true, isGM: true },
    actors,
    items: Object.assign([...items], { fromCompendium: (doc) => doc }),
    scenes,
    packs: new Map([
      ["naruto-d20.skills", { metadata: {}, getDocuments: async () => [] }],
      ...packs.map((pack, index) => [`world.${index}`, pack]),
    ]),
    i18n: { format: (key, { count, packs: names }) => `${key} ${count ?? names}` },
    settings: {
      get: (scope, key) => settings[`${scope}.${key}`],
      set: async (scope, key, value) => (settings[`${scope}.${key}`] = value),
    },
  });
  const version = () => settings["naruto-d20.migrationVersion"];

  describe("planTechniqueUpdate", () => {
    it("replaces the whole system and leaves nothing pending", () => {
      const { system } = planTechniqueUpdate(makeItem("t", { system: { rank: 3 } }));
      assert.ok(system instanceof Replacement);
      assert.deepEqual(system.value, {
        actions: { action1: { name: "Use", sort: 0 } },
        changes: {},
        rank: 3,
      });
    });

    it("moves references to the old athletics skill along", () => {
      const item = makeItem("t", { system: { changes: { c1: { target: "skill.ath" } } } });
      const { system } = planTechniqueUpdate(item);
      assert.equal(system.value.changes.c1.target, "skill.athletics");
    });

    it("moves a skill check and action formulas to athletics along", () => {
      const item = makeItem("t", {
        system: {
          automation: { skillCheck: "ath" },
          actions: { a1: { name: "@skills.athlete", damage: [{ formula: "@skills.ath.rank" }] } },
        },
      });
      const { system } = planTechniqueUpdate(item);
      assert.equal(system.value.automation.skillCheck, "athletics");
      assert.deepEqual(system.value.actions, {
        a1: { name: "@skills.athlete", damage: [{ formula: "@skills.athletics.rank" }] },
      });
    });

    it("leaves saved techniques and other items alone", () => {
      assert.equal(planTechniqueUpdate(makeItem("t", { pending: false })), null);
      assert.equal(planTechniqueUpdate(makeItem("f", { type: "feat" })), null);
    });
  });

  it("saves techniques in actors, tokens, the world and unlocked compendia", async () => {
    const items = Array.from({ length: 5 }, (_, index) => makeItem(`t${index}`));
    const [inActor, inToken, inWorld, inPack, inLockedPack] = items;
    const base = makeActor("base", []);
    const token = makeActor("token", [inToken]);
    const delta = { items: { manages: () => true } };
    const makePack = (documents, locked) => ({
      locked,
      metadata: { packageType: "world", type: "Item", label: "Pack" },
      getDocuments: async () => documents,
    });
    globalThis.game = makeGame({
      actors: [base, makeActor("a", [inActor])],
      items: [inWorld],
      scenes: [{ tokens: [{ actorLink: false, actor: token, baseActor: base, delta }] }],
      packs: [makePack([inPack], false), makePack([inLockedPack], true)],
    });
    await runModuleMigrations();
    assert.deepEqual(items.map(isPending), [false, false, false, false, true]);
    assert.equal(version(), 2);
  });

  it("saves only the techniques a token holds itself, even over an inherited one", async () => {
    const base = makeActor("base", [makeItem("inherited"), makeItem("changed")]);
    // Inherited copies stay marked until Foundry rebuilds the token's actor.
    const token = makeActor(
      "token",
      ["inherited", "changed", "own"].map((id) => makeItem(id)),
    );
    const delta = { items: { manages: (id) => id !== "inherited" } };
    globalThis.game = makeGame({
      actors: [base],
      scenes: [{ tokens: [{ actorLink: false, actor: token, baseActor: base, delta }] }],
    });
    await runModuleMigrations();
    assert.deepEqual(base.updated, ["inherited", "changed"]);
    assert.deepEqual(token.updated, ["changed", "own"]);
    assert.equal(version(), 2);
  });

  it("goes on after a failure, warns, and finishes on the next load", async () => {
    const broken = makeActor("broken", [makeItem("x")], { fail: true });
    const fine = makeActor("fine", [makeItem("y")]);
    globalThis.game = makeGame({ actors: [broken, fine] });
    await runModuleMigrations();
    assert.equal(isPending(fine.items[0]), false);
    assert.equal(version(), 1);
    assert.equal(warnings.length, 1);

    broken.fail = false;
    await runModuleMigrations();
    assert.equal(isPending(broken.items[0]), false);
    assert.deepEqual(fine.updated, ["y"]);
    assert.equal(version(), 2);
  });

  it("does not repeat the first migration in a world that had it", async () => {
    const feat = makeItem("feat", {
      type: "feat",
      pending: false,
      system: { changes: { c1: { target: "skill.ath" } } },
    });
    const actor = makeActor("a", [feat, makeItem("t")]);
    actor.flags["naruto-d20"].hasChakra = true;
    globalThis.game = makeGame({ actors: [actor] });
    game.packs.get("naruto-d20.skills").getDocuments = async () => {
      throw new Error("not needed");
    };
    await runModuleMigrations();
    assert.deepEqual(actor.updated, ["t"]);
    assert.equal(version(), 2);
  });

  it("runs the older maintenance migration only on saved techniques", async () => {
    settings["naruto-d20.maintenanceMigrationVersion"] = 1;
    const technique = makeItem("t");
    technique.name = "Kousoku (Rank 1)";
    const actor = makeActor("a", [technique], { fail: true });
    globalThis.game = makeGame({ actors: [actor] });
    await runModuleMigrations();
    assert.equal(settings["naruto-d20.maintenanceMigrationVersion"], 1);

    actor.fail = false;
    await runModuleMigrations();
    assert.equal(technique.refused, 0);
    assert.equal(settings["naruto-d20.maintenanceMigrationVersion"], 3);
    assert.equal(version(), 2);
  });
});
