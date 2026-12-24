import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

const MODULE = "naruto-d20";
const getPath = (object, path) => path.split(".").reduce((target, key) => target?.[key], object);
const setPath = (object, path, value) => {
  const keys = path.split(".");
  const last = keys.pop();
  let target = object;
  for (const key of keys) target = target[key] ??= {};
  target[last] = value;
};
const updatable = (document) => {
  document.update = async (changes) => {
    for (const [path, value] of Object.entries(changes)) setPath(document, path, value);
  };
  return document;
};

let settings;
let rolls;
let warnings;
let cards;
let message;
const hooks = {};

class FakeRoll {
  constructor(formula, total) {
    Object.assign(this, { formula, total, dice: [{ faces: 20, modifiers: [] }] });
  }
  async evaluate() {
    this.total = rolls.shift();
  }
  async render() {
    return `<i>${this.total}</i>`;
  }
}

globalThis.Actor = class {};
globalThis.HTMLElement = class {
  closest() {
    return { dataset: { messageId: "card" } };
  }
};
globalThis.Roll = FakeRoll;
globalThis.Hooks = { on: (name, handler) => (hooks[name] = handler) };
globalThis.foundry = {
  utils: { getProperty: getPath, deepClone: structuredClone },
  applications: {
    handlebars: {
      renderTemplate: async (_template, data) =>
        data.title ?? data.notes.map(({ text }) => text).join("|"),
    },
  },
};
globalThis.game = {
  user: { id: "user", isGM: true },
  time: { worldTime: 100_000_000 },
  messages: { get: () => message },
  i18n: {
    localize: (key) => key,
    format: (key, data) => `${key.split(".").pop()}${JSON.stringify(data)}`,
  },
  settings: { get: (_module, key) => settings[key] },
};
globalThis.ui = { notifications: { warn: (text) => warnings.push(text), info: () => {} } };
globalThis.ChatMessage = {
  implementation: { getSpeaker: () => ({}), applyMode: (data) => data },
  create: async ({ content }) => cards.push(content),
};
globalThis.pf1 = {
  dice: {
    dialog: { prompt: async () => ({}) },
    d20Roll: async ({ parts, dc }) => {
      message = updatable({
        parts,
        dc,
        content: "", // Foundry draws the roll of a message without content
        isOwner: true,
        isContentVisible: true,
        rolls: [new FakeRoll("1d20", rolls.shift())],
        flags: {},
        getFlag: (scope, key) => message.flags[scope]?.[key],
        setFlag: async (scope, key, value) => ((message.flags[scope] ??= {})[key] = value),
      });
      return { roll: message.rolls[0], message };
    },
  },
};

const { attemptLearnTechnique, registerLearnCardContextMenu } =
  await import("../scripts/features/techniques/learn.mjs");
const { attemptMasterTechnique, registerMasterCardContextMenu } =
  await import("../scripts/features/techniques/master.mjs");
const { registerNarutoRollContextMenu } = await import("../scripts/features/chat/rerolls.mjs");
registerLearnCardContextMenu();
registerMasterCardContextMenu();
registerNarutoRollContextMenu();
const menu = [];
hooks.getChatMessageContextOptions(null, menu);
const [ACTION_POINT, KEEP_NEW] = menu;
const isOffered = (entry) => !!entry.visible(new HTMLElement());
const choose = (entry) => entry.onClick(null, new HTMLElement());

function makeTechnique(system = {}) {
  const actor = updatable(new Actor());
  Object.assign(actor, {
    name: "Ninja",
    isOwner: true,
    effects: [],
    setConditions: async () => ({}),
    system: {
      details: { level: { value: 5 } },
      abilities: { wis: { mod: 2 } },
      skills: { ckc: { ability: "wis", rank: 0 }, kar: { rank: 0 } },
    },
    flags: {
      [MODULE]: {
        actionPoints: 2,
        chakra: { pool: { max: 50, value: 50, temp: 0 }, reserve: { value: 9, max: 9 } },
        learn: { ckc: { base: 5, attemptsBonus: 0 } },
      },
    },
  });
  actor.system.skills.ckc.rank = 1; // 1 + 2 + 0 = 3 attempts
  const item = updatable({
    id: "tech",
    name: "Tech",
    actor,
    system: {
      rank: 1,
      mastery: 0,
      discipline: "Chakra Control",
      derived: { successes: 2, successModifier: 1, learnDC: 15 },
      learning: {},
      masteryLearning: {},
      ...system,
    },
  });
  actor.items = Object.assign([item], { get: (id) => (id === item.id ? item : undefined) });
  globalThis.fromUuidSync = () => actor;
  return { actor, item };
}

beforeEach(() => {
  settings = {
    learningProgressionMode: "standard",
    deductLearningChakra: true,
    learnMarginInclusive: true,
  };
  [rolls, warnings, cards] = [[], [], []];
  message = null;
});

const FLOWS = [
  {
    name: "learning",
    train: attemptLearnTechnique,
    runKey: "learning",
    start: {},
    currentPath: `flags.${MODULE}.learning.currentTechniqueId`,
  },
  {
    name: "mastery",
    train: attemptMasterTechnique,
    runKey: "masteryLearning",
    // Step 2 needs 1 success, and 1 more from the technique's modifier.
    start: { learning: { learned: true }, mastery: 1 },
    currentPath: `flags.${MODULE}.mastery.currentTechniqueId`,
  },
];

for (const { name, train, runKey, start, currentPath } of FLOWS) {
  describe(`a ${name} attempt`, () => {
    const setup = (run = {}) => {
      const { actor, item } = makeTechnique({
        ...start,
        [runKey]: { ...start[runKey], ...run },
      });
      const pool = () => actor.flags[MODULE].chakra.pool.value;
      return { actor, item, pool, run: () => item.system[runKey] };
    };

    it("saves the run, charges the chakra and writes one card", async () => {
      const { actor, item, pool, run } = setup();
      rolls = [15];
      await train(item);
      const { progress, attemptsUsed, failureInsight, trainingBlocks, chakraSpent, mode } = run();
      assert.deepEqual(
        { progress, attemptsUsed, failureInsight, trainingBlocks, chakraSpent, mode },
        {
          progress: 1,
          attemptsUsed: 1,
          failureInsight: 0,
          trainingBlocks: 2,
          chakraSpent: 40,
          mode: "standard",
        },
      );
      assert.equal(pool(), 10);
      assert.equal(getPath(actor, currentPath), "tech");
      assert.match(message.content, /^<i>15<\/i><div class="naruto-learn-progression success">/);
      assert.deepEqual(cards, []);
    });

    it("adds the insight of past failures to the roll, and only up to 5", async () => {
      settings.deductLearningChakra = false;
      const { actor, item, run } = setup({ failureInsight: 5 });
      setPath(actor, currentPath, "tech");
      rolls = [1];
      await train(item);
      assert.ok(message.parts.includes("5[Failure Insight]"));
      assert.equal(run().failureInsight, 5);
    });

    it("starts over when the attempts run out", async () => {
      const { item, run } = setup({ progress: 1, attemptsUsed: 2, actionPointBonus: 3 });
      rolls = [1];
      await train(item);
      const { progress, attemptsUsed, failureInsight, actionPointBonus } = run();
      assert.deepEqual([progress, attemptsUsed, failureInsight, actionPointBonus], [0, 0, 0, 0]);
      assert.equal(isOffered(KEEP_NEW), false);
    });

    it("loses a run left for more than 30 days, and says so", async () => {
      const { item, run } = setup({ progress: 1, attemptsUsed: 2, lastTrainingAt: 1 });
      rolls = [15];
      await train(item);
      assert.deepEqual([run().progress, run().attemptsUsed], [1, 1]);
      assert.equal(cards.length, 1);
      assert.match(cards[0], /TrainingInterruptedTitle/);
    });

    it("does not roll without the chakra to pay for it", async () => {
      const { actor, item, run } = setup();
      actor.flags[MODULE].chakra.pool.value = 39;
      await train(item);
      assert.equal(message, null);
      assert.equal(run().attemptsUsed, undefined);
      assert.match(warnings[0], /TrainingChakraRequired/);
    });

    it("changes nothing when the roll is cancelled", async () => {
      const { item, pool, run } = setup();
      const original = pf1.dice.dialog.prompt;
      pf1.dice.dialog.prompt = async () => null;
      try {
        await train(item);
      } finally {
        pf1.dice.dialog.prompt = original;
      }
      assert.deepEqual([pool(), run().attemptsUsed], [50, undefined]);
    });

    it("counts a reroll as the same attempt, and charges it once", async () => {
      const { item, pool, run } = setup();
      rolls = [1, 15];
      await train(item);
      assert.equal(run().failureInsight, 1);
      await choose(KEEP_NEW);
      const { progress, attemptsUsed, failureInsight } = run();
      assert.deepEqual([progress, attemptsUsed, failureInsight, pool()], [1, 1, 0, 10]);
      assert.match(message.content, /naruto-reroll-card[\s\S]*naruto-learn-progression success/);
      assert.equal(isOffered(KEEP_NEW), false);
    });

    it("adds an Action Point once and keeps it for the rest of the run", async () => {
      settings.learningProgressionMode = "fourHourBlocks"; // target 4, 20 chakra a roll
      const { actor, item, pool, run } = setup();
      rolls = [12, 3, 15];
      await train(item);
      await choose(ACTION_POINT);
      assert.deepEqual([run().progress, run().attemptsUsed, run().actionPointBonus], [1, 1, 3]);
      assert.deepEqual([actor.flags[MODULE].actionPoints, pool()], [1, 30]);
      await train(item);
      assert.ok(message.parts.includes("3[Action Point]"));
      assert.equal(isOffered(ACTION_POINT), false);
    });

    it("does not alter a card once the technique moved on", async () => {
      const { item, run } = setup();
      rolls = [1];
      await train(item);
      run().progress = 1;
      assert.deepEqual([isOffered(ACTION_POINT), isOffered(KEEP_NEW)], [false, false]);
    });
  });
}

describe("completing a run", () => {
  beforeEach(() => (settings.deductLearningChakra = false));

  it("learning marks the technique as learned and keeps the history", async () => {
    const { actor, item } = makeTechnique({ learning: { progress: 1, attemptsUsed: 1 } });
    rolls = [15];
    await attemptLearnTechnique(item);
    const { learned, progress, attemptsUsed } = item.system.learning;
    assert.deepEqual([learned, progress, attemptsUsed], [true, 2, 2]);
    assert.equal(actor.flags[MODULE].learning.currentTechniqueId, null);
    assert.equal(item.system.mastery, 0);
  });

  it("mastery advances one step, clears the run and names the step reached", async () => {
    const { actor, item } = makeTechnique({
      learning: { learned: true },
      mastery: 1,
      masteryLearning: { progress: 1, attemptsUsed: 1, trainingBlocks: 2 },
    });
    rolls = [15];
    await attemptMasterTechnique(item);
    const { progress, attemptsUsed, trainingBlocks } = item.system.masteryLearning;
    assert.deepEqual([item.system.mastery, progress, attemptsUsed, trainingBlocks], [2, 0, 0, 0]);
    assert.match(message.content, /StepAchievedLead\{"step":2,/);
    assert.equal(actor.flags[MODULE].mastery.currentTechniqueId, null);
  });

  it("only the fifth mastery step has the -2 penalty", async () => {
    for (const [mastery, expected] of [
      [3, false],
      [4, true],
    ]) {
      const { item } = makeTechnique({ learning: { learned: true }, mastery });
      rolls = [1];
      await attemptMasterTechnique(item);
      assert.equal(message.parts.includes("-2[Step 5 Mastery]"), expected);
    }
  });
});
