import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import { answerDialogs, escapeHTML } from "./support/fake-applications.mjs";

Math.clamp ??= (value, min, max) => Math.min(Math.max(value, min), max);

const { TapReservesDialog } = await import("../scripts/features/chakra/tap-reserves.mjs");
const { rollD20Check } = await import("../scripts/features/chat/d20-check.mjs");
const { rollDispelCheck } = await import("../scripts/features/techniques/dispel-check.mjs");
const { attemptLearnTechnique } = await import("../scripts/features/techniques/learn.mjs");
const { attemptMasterTechnique } = await import("../scripts/features/techniques/master.mjs");
const { computeTechniqueDerived } = await import("../scripts/features/techniques/model.mjs");
const { rollTechniqueSkillCheck } = await import("../scripts/features/techniques/skill-check.mjs");

const getProperty = (object, path) => path.split(".").reduce((node, key) => node?.[key], object);

describe("PF1e 12 rolls", () => {
  const originals = {};
  let settings, prompts, rolls, answer, hooks, message;
  beforeEach(() => {
    for (const key of ["Hooks", "game", "ui", "pf1", "foundry", "ChatMessage", "CONFIG"])
      originals[key] = globalThis[key];
    settings = { skipRollDialogs: false, learningProgressionMode: "standard", messageMode: "gm" };
    prompts = [];
    rolls = [];
    answer = { messageMode: "self", bonus: "1" };
    hooks = {};
    // PF1e 12 leaves the card's content to Foundry, which draws the roll itself.
    message = {
      id: "message1",
      content: "",
      whisper: [],
      flags: {},
      rolls: [{ total: 15, render: async () => "<div>roll</div>", dice: [{ faces: 20 }] }],
      update: async (data) => Object.assign(message, data),
      setFlag: async (_scope, key, value) => (message.flags[key] = value),
    };
    globalThis.Hooks = {
      on: (name, fn) => (hooks[name] = fn) && name,
      off: (name) => delete hooks[name],
    };
    globalThis.game = {
      settings: { get: (_scope, key) => settings[key] },
      i18n: { localize: (key) => key, format: (key) => key },
      time: { worldTime: 100 },
    };
    globalThis.ui = { notifications: { warn() {}, info() {} } };
    globalThis.CONFIG = { ChatMessage: { modes: { public: {}, ic: {} } } };
    globalThis.ChatMessage = { implementation: { getSpeaker: () => ({}) } };
    globalThis.foundry = {
      utils: {
        getProperty,
        deepClone: structuredClone,
        mergeObject: (a, b) => ({ ...a, ...b }),
        isEmpty: (o) => !Object.keys(o).length,
      },
      applications: { handlebars: { renderTemplate: async () => "<p>block</p>" } },
    };
    globalThis.pf1 = {
      config: { skills: {}, bonusTypes: {} },
      dice: {
        D20RollPF: { STANDARD_ROLL: "1d20" },
        dialog: {
          prompt: async (options) => {
            prompts.push(options);
            return answer;
          },
        },
        // Unlike in v11, rolls at once and never asks.
        d20Roll: async (options) => {
          rolls.push(options);
          return { roll: message.rolls[0], message };
        },
      },
    };
  });
  afterEach(() => {
    for (const [key, value] of Object.entries(originals)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  });

  function makeActor() {
    const actor = {
      id: "actor1",
      uuid: "Actor.actor1",
      name: "Ninja",
      isOwner: true,
      items: new Map(),
      flags: {
        "naruto-d20": {
          chakra: { pool: { value: 50, temp: 0 }, reserve: { value: 10 } },
          learn: { nin: { base: 5, abilityMod: 2, buffBonus: 0, miscBonus: 0, total: 7 } },
        },
      },
      system: {
        details: { level: { value: 5 } },
        abilities: { int: { mod: 2 } },
        skills: { nin: { rank: 5, ability: "int" }, ckc: { rank: 5, ability: "wis" } },
      },
      updates: [],
      update: async (data) => actor.updates.push(data),
      getRollData: () => ({}),
    };
    return actor;
  }
  function makeTechnique({ learned = false } = {}) {
    const actor = makeActor();
    const system = {
      rank: 1,
      complexity: "E-Class",
      discipline: "Ninjutsu",
      mastery: 0,
      learning: { learned },
      masteryLearning: {},
      links: { prerequisites: [] },
      automation: {},
    };
    system.derived = computeTechniqueDerived(system);
    const item = { id: "tech1", name: "Katon", actor, system, updates: [] };
    item.update = async (data) => item.updates.push(data);
    actor.items.set("tech1", item);
    return { actor, item };
  }

  describe("rollD20Check", () => {
    it("asks first and rolls with the answer", async () => {
      const result = await rollD20Check({ parts: ["2"], dc: 15 });
      assert.equal(prompts[0].dc, 15);
      assert.equal(rolls[0].formData, answer);
      assert.equal(result.message, message);
    });

    it("rolls nothing when the dialog is closed", async () => {
      answer = null;
      assert.equal(await rollD20Check({ parts: [] }), null);
      assert.deepEqual(rolls, []);
    });

    it("skips the dialog when the player's setting says so", async () => {
      settings.skipRollDialogs = true;
      await rollD20Check({ parts: [] });
      assert.deepEqual(prompts, []);
      assert.equal(rolls.length, 1);
    });
  });

  for (const [name, attempt, learned, progress] of [
    ["learning", attemptLearnTechnique, false, "system.learning.learned"],
    ["mastering", attemptMasterTechnique, true, "system.mastery"],
  ]) {
    describe(name, () => {
      it("reads the total, saves the progress and returns the chat message", async () => {
        const { item } = makeTechnique({ learned });
        message.rolls[0].total = 40;
        const result = await attempt(item);
        assert.equal(result.message, message);
        assert.equal(item.updates.length, 1);
        assert.ok(item.updates[0][progress]);
      });

      it("keeps the roll on the card next to the progress", async () => {
        const { item } = makeTechnique({ learned });
        await attempt(item);
        assert.match(message.content, /^<div>roll<\/div><div class="naruto-learn-progression/);
      });

      it("changes nothing when the dialog is closed", async () => {
        const { actor, item } = makeTechnique({ learned });
        answer = null;
        assert.equal(await attempt(item), undefined);
        assert.deepEqual(item.updates, []);
        assert.ok(!actor.updates.some((update) => Object.keys(update).some((k) => /pool/.test(k))));
      });
    });
  }

  it("marks a technique's own skill check for rerolls and survives a closed dialog", async () => {
    const actor = makeActor();
    const item = { system: { automation: { skillCheck: "blf" } } };
    const skills = [];
    actor.rollSkill = async (id) => (skills.push(id), { roll: message.rolls[0], message });
    assert.equal(await rollTechniqueSkillCheck(actor, item), message);
    // PF1e 12 warns about v11's "blf".
    assert.deepEqual(skills, ["bluff"]);
    assert.equal(message.flags.reroll.source, "technique-skill-check");
    actor.rollSkill = async () => undefined;
    assert.equal(await rollTechniqueSkillCheck(actor, item), null);
  });

  it("asks for the dispel check's DC", async () => {
    await rollDispelCheck(makeActor(), { name: "Kai", system: { automation: {} } });
    assert.equal(prompts.length, 1);
    assert.equal(rolls.length, 1);
  });

  describe("choosing the discipline of a Training technique", () => {
    const training = () => {
      const made = makeTechnique({ learned: false });
      made.item.system.discipline = "Training";
      made.item.system.subtype = "Ninjutsu or Taijutsu";
      globalThis.foundry.utils.escapeHTML = escapeHTML;
      return made;
    };

    it("rolls and saves nothing when cancelled or dismissed", async () => {
      for (const choice of [{ press: "cancel" }, null]) {
        const { actor, item } = training();
        answerDialogs(choice);
        assert.equal(await attemptLearnTechnique(item), undefined);
        assert.deepEqual(item.updates, []);
        assert.deepEqual(actor.updates, []);
        assert.deepEqual(rolls, []);
      }
    });

    it("saves the discipline picked", async () => {
      const { item } = training();
      answerDialogs({ press: "roll", fields: { "training-discipline": "Taijutsu" } });
      await attemptLearnTechnique(item);
      assert.deepEqual(item.updates[0], { "system.learning.selectedDiscipline": "Taijutsu" });
    });
  });

  describe("tapping reserves", () => {
    const tap = async (total) => {
      const actor = makeActor();
      let rolledWith;
      actor.rollSkill = async (key, options) => {
        rolledWith = { ...options, parts: [], messageData: { system: {} } };
        assert.notEqual(hooks["pf1.roll.skill.configure"](actor, key, rolledWith), false);
        return total === null ? undefined : { roll: { total }, message };
      };
      const dialog = new TapReservesDialog(actor);
      dialog.actor = actor;
      dialog._readValues = () => ({
        amount: 3,
        seal: "none",
        swift: false,
        sitBonus: "",
        messageMode: "gm",
      });
      await dialog._onRoll();
      return { actor, rolledWith };
    };
    const moved = (actor) =>
      actor.updates.find((update) => "flags.naruto-d20.chakra.pool.temp" in update);

    it("moves the chakra on a success", async () => {
      const { actor, rolledWith } = await tap(13);
      assert.deepEqual(moved(actor), {
        "flags.naruto-d20.chakra.reserve.value": 7,
        "flags.naruto-d20.chakra.pool.temp": 3,
      });
      assert.equal(rolledWith.messageMode, "gm");
      assert.equal(rolledWith.flavor, "NarutoD20.Cards.TapReservesFlavor");
      assert.ok(rolledWith.messageData.flags["naruto-d20"].reroll);
      assert.deepEqual(hooks, {});
    });

    it("moves nothing on a failure or a cancelled roll", async () => {
      assert.equal(moved((await tap(12)).actor), undefined);
      assert.equal(moved((await tap(null)).actor), undefined);
    });
  });
});
