import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import { answerDialogs, escapeHTML } from "./support/fake-applications.mjs";

const { applyModeBuff, applyTechniqueBuff, clearBuffLookupCache, extractTemporaryChakraGrant } =
  await import("../scripts/features/automation/buffs/application.mjs");

const FLAGS = "naruto-d20";
const GLOBALS = ["foundry", "game", "ui", "RollPF"];

/** A buff as a PF1e 12 pack holds it: changes keyed by ID. */
const packBuff = (id, name, changes = {}) => ({
  uuid: `Compendium.naruto-d20.technique-buffs.Item.${id}`,
  _id: id,
  name,
  toObject: () => ({
    _id: id,
    name,
    type: "buff",
    system: { changes, duration: { units: "round", value: "3", end: "turnEnd" } },
  }),
});

const SEI_MON = packBuff("b1", "SEI-MON KAI", {
  anhZjYY5: { _id: "anhZjYY5", type: "untyped", target: "temporaryChakra", formula: "8" },
  bcdefghi: { _id: "bcdefghi", type: "untyped", target: "str", formula: "4" },
});

describe("technique buffs on PF1e 12", () => {
  const originals = {};
  let log, failCreation;
  beforeEach(() => {
    for (const key of GLOBALS) originals[key] = globalThis[key];
    log = [];
    failCreation = false;
    clearBuffLookupCache();
    const buffs = [
      SEI_MON,
      packBuff("b2", "IRON STANCE"),
      packBuff("b3", "CHAMPURU (Dexterity)"),
      packBuff("b4", "CHAMPURU (Strength)"),
    ];
    const pack = {
      getIndex: async () => buffs.map(({ _id, name }) => ({ _id, name })),
      getDocument: async (id) => buffs.find((buff) => buff._id === id),
    };
    globalThis.foundry = { ...originals.foundry, utils: { escapeHTML } };
    globalThis.game = {
      user: { id: "me", targets: new Set() },
      i18n: { localize: (key) => key, format: (key) => key },
      settings: { get: (_module, key) => (key === "buffTargetFiltering" ? "auto" : "") },
      packs: new Map([["naruto-d20.technique-buffs", pack]]),
      combat: null,
      time: { worldTime: 60 },
    };
    globalThis.ui = { notifications: { warn: (message) => log.push(`warn ${message}`) } };
    globalThis.RollPF = {
      safeRollSync: (formula, data) => ({ total: Number(formula) || data.cl }),
    };
  });
  afterEach(() => {
    for (const key of GLOBALS) {
      if (originals[key] === undefined) delete globalThis[key];
      else globalThis[key] = originals[key];
    }
  });

  function makeActor(name = "Ninja", isOwner = true) {
    const items = new Map();
    items[Symbol.iterator] = () => items.values();
    items.find = (predicate) => [...items.values()].find(predicate);
    const actor = { name, isOwner, items, flags: { [FLAGS]: { chakra: { pool: { temp: 2 } } } } };
    actor.updates = [];
    actor.update = async (data) => actor.updates.push(data);
    actor.createEmbeddedDocuments = async (_type, data) => {
      if (failCreation) throw new Error("no room");
      return data.map((source) => {
        const item = { ...source, id: `new-${source.name}`, actor, updates: [] };
        item.update = async (changes) => item.updates.push(changes);
        items.set(item.id, item);
        log.push(`create ${source.name}`);
        return item;
      });
    };
    actor.deleteEmbeddedDocuments = async (_type, ids) => {
      for (const id of ids) {
        log.push(`delete ${items.get(id).name}`);
        items.delete(id);
      }
    };
    return actor;
  }

  function addTechnique(actor, { id = "t1", name, targetMode = "self", subtype = "", ...rest }) {
    const technique = {
      id,
      name,
      type: "naruto-d20.technique",
      actor,
      system: { subtype, automation: { enabled: true, targetMode, ...rest } },
    };
    actor.items.set(id, technique);
    return technique;
  }
  const buffsOf = (actor) => [...actor.items.values()].filter((item) => item.type === "buff");

  it("adds up temporary chakra from changes keyed by ID", () => {
    assert.equal(extractTemporaryChakraGrant(SEI_MON.toObject().system.changes), 8);
    assert.equal(extractTemporaryChakraGrant(), 0);
  });

  it("creates the buff active, with the action's duration and its temporary chakra", async () => {
    const actor = makeActor();
    const technique = addTechnique(actor, { name: "SEI-MON KAI" });
    await applyTechniqueBuff(technique, actor, { duration: { units: "minute", value: "10" } });
    const [buff] = buffsOf(actor);
    assert.equal(buff._id, undefined);
    assert.equal(buff.system.active, true);
    assert.deepEqual(buff.system.duration, { units: "minute", value: "10", end: "turnEnd" });
    assert.deepEqual(buff.flags[FLAGS], {
      sourceId: SEI_MON.uuid,
      temporaryChakra: { remaining: 8 },
    });
    assert.deepEqual(actor.updates, [{ "flags.naruto-d20.chakra.pool.temp": 10 }]);
  });

  it("renews the same buff instead of adding another", async () => {
    const actor = makeActor();
    const technique = addTechnique(actor, { name: "SEI-MON KAI" });
    const action = { duration: { units: "round", value: "5" } };
    await applyTechniqueBuff(technique, actor, action);
    await applyTechniqueBuff(technique, actor, action);
    assert.equal(buffsOf(actor).length, 1);
    assert.deepEqual(buffsOf(actor)[0].updates, [
      {
        "system.active": true,
        "system.duration.units": "round",
        "system.duration.value": "5",
        "flags.naruto-d20.temporaryChakra.remaining": 16,
      },
    ]);
  });

  it("applies to selected targets the user owns and warns about the others", async () => {
    const actor = makeActor();
    const ally = makeActor("Ally");
    const enemy = makeActor("Enemy", false);
    const technique = addTechnique(actor, { name: "SEI-MON KAI", targetMode: "selected" });
    game.user.targets = new Set([{ actor: ally }, { actor: enemy }]);
    await applyTechniqueBuff(technique, actor, {});
    assert.deepEqual(
      [actor, ally, enemy].map((a) => buffsOf(a).length),
      [0, 1, 0],
    );
    assert.deepEqual(log, ["create SEI-MON KAI", "warn NarutoD20.Automation.NoPermission"]);
  });

  it("drops the other stance only once the new one is on", async () => {
    const setUp = () => {
      const actor = makeActor();
      addTechnique(actor, { id: "old", name: "WIND STANCE", subtype: "Stance" });
      actor.items.set("oldBuff", {
        id: "oldBuff",
        name: "WIND STANCE",
        type: "buff",
        flags: { [FLAGS]: { stanceSourceTechniqueId: "old" } },
      });
      return [addTechnique(actor, { name: "IRON STANCE", subtype: "Stance" }), actor];
    };
    await applyTechniqueBuff(...setUp(), {});
    assert.deepEqual(log, ["create IRON STANCE", "delete WIND STANCE"]);

    failCreation = true;
    const [technique, actor] = setUp();
    await assert.rejects(applyTechniqueBuff(technique, actor, {}), /no room/);
    assert.ok(actor.items.has("oldBuff"));
  });

  it("switches modes the same way", async () => {
    const actor = makeActor();
    const technique = addTechnique(actor, {
      name: "CHAMPURU",
      subtype: "Stance",
      maintenance: { enabled: true, choice: "mode" },
    });
    answerDialogs({ press: "dex" });
    await applyTechniqueBuff(technique, actor, {});
    await applyModeBuff(technique, actor, { modeId: "str" });
    assert.deepEqual(log, [
      "create CHAMPURU (Dexterity)",
      "create CHAMPURU (Strength)",
      "delete CHAMPURU (Dexterity)",
    ]);
  });
});
