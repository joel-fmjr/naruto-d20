import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

let mode = "standard";
let deduct = true;
globalThis.game = {
  i18n: { localize: (key) => key },
  settings: {
    get: (_module, key) =>
      ({ learningProgressionMode: mode, deductLearningChakra: deduct, learnMarginInclusive: true })[
        key
      ],
  },
};

const { applyTrainingChakraDeduction, convertTrainingState, requiredTrainingBlocks } =
  await import("../scripts/data/training-progression.mjs");
const { LEARNING, buildLearningView } = await import("../scripts/features/techniques/learn.mjs");
const { buildAttemptResult } = await import("../scripts/features/techniques/training-attempt.mjs");
const { buildMasteryView } = await import("../scripts/features/techniques/master.mjs");
const { buildModeStamps, keepStoredTraining } =
  await import("../scripts/features/techniques/training-mode.mjs");

const BLOCKS = "fourHourBlocks";
const rule = { rank: 3, successes: 3, maxAttempts: 5 }; // 3 successes, or 18 blocks

const actor = {
  flags: { "naruto-d20": { chakra: { pool: { max: 53, value: 53, temp: 0 } } } },
  system: { abilities: { wis: { mod: 2 } }, skills: { ckc: { ability: "wis", rank: 4 } } },
};
const technique = (system) => ({
  id: "tech",
  type: "naruto-d20.technique",
  actor,
  system: {
    rank: 3,
    discipline: "Chakra Control",
    derived: { successes: 3, successModifier: 0, learnDC: 17 },
    ...system,
  },
});

beforeEach(() => {
  mode = "standard";
  deduct = true;
});

describe("training mode conversion", () => {
  it("keeps the proportion of the progress, rounded down", () => {
    const toBlocks = (progress) =>
      convertTrainingState({ mode: "standard", progress, trainingBlocks: 12 }, BLOCKS, rule);
    assert.deepEqual([toBlocks(2).progress, toBlocks(2).attemptsUsed], [12, 12]);

    const toStandard = (progress) =>
      convertTrainingState({ mode: BLOCKS, progress, attemptsUsed: 30 }, "standard", rule);
    assert.deepEqual(
      [2, 8, 12, 17].map((progress) => toStandard(progress).progress),
      [0, 1, 2, 2],
      "an unfinished run never becomes complete",
    );
    assert.equal(toStandard(8).attemptsUsed, 1);
  });

  it("always leaves an attempt after moving to the standard mode", () => {
    const run = { mode: BLOCKS, progress: 17, attemptsUsed: 30 };
    const converted = convertTrainingState(run, "standard", { ...rule, maxAttempts: 1 });
    assert.equal(converted.attemptsUsed, 0);
  });

  it("converts the GM's target with the progress", () => {
    const five = { mode: "standard", progress: 2, successesOverride: 5 };
    const blocks = convertTrainingState(five, BLOCKS, rule);
    assert.deepEqual([blocks.successesOverride, blocks.progress], [30, 12]);
    const back = convertTrainingState(blocks, "standard", rule);
    assert.deepEqual([back.successesOverride, back.progress], [5, 2]);
  });

  it("reads a run without a mode, or in the same mode, as it is", () => {
    for (const run of [{ progress: 2 }, { mode: "standard", progress: 2 }]) {
      assert.equal(convertTrainingState(run, "standard", rule).progress, 2);
    }
  });

  it("shows learning and mastery converted without changing what is stored", () => {
    const item = technique({
      mastery: 3,
      learning: { mode: BLOCKS, progress: 8, attemptsUsed: 5, trainingBlocks: 5 },
      masteryLearning: { mode: BLOCKS, progress: 7, attemptsUsed: 4, trainingBlocks: 4 },
    });
    const learning = buildLearningView(item, actor);
    assert.deepEqual([learning.progress, learning.targetProgress], [1, 3]);
    const mastery = buildMasteryView(item, actor);
    assert.deepEqual([mastery.progress, mastery.targetProgress], [1, 2]);
    assert.deepEqual([item.system.learning.progress, item.system.masteryLearning.progress], [8, 7]);
  });
});

describe("saving the technique sheet after a mode change", () => {
  const run = { mode: BLOCKS, progress: 8, attemptsUsed: 5, trainingBlocks: 5 };
  const form = (item) => {
    const { progress, attemptsUsed, successesOverride } = buildLearningView(item, actor);
    return {
      "system.chakraCost": 3,
      "system.learning.progress": progress,
      "system.learning.attemptsUsed": attemptsUsed,
      "system.learning.successesOverride": successesOverride,
    };
  };

  it("drops the converted numbers nobody edited", () => {
    const item = technique({ learning: run });
    const data = form(item);
    keepStoredTraining(data, item);
    assert.deepEqual(data, { "system.chakraCost": 3 });
  });

  it("stores the whole run in the current mode when one of them is edited", () => {
    const item = technique({ learning: run });
    const data = { ...form(item), "system.learning.progress": 2 };
    keepStoredTraining(data, item);
    assert.deepEqual(data, {
      "system.chakraCost": 3,
      "system.learning.mode": "standard",
      "system.learning.progress": 2,
      "system.learning.attemptsUsed": 1,
      "system.learning.successesOverride": null,
    });
  });
});

describe("runs older than the stored mode", () => {
  it("are marked with the mode they were counted in, and only those", () => {
    const items = [
      { ...technique({ learning: { mode: "", progress: 9 }, masteryLearning: {} }), id: "old" },
      { ...technique({ learning: { mode: "standard", progress: 1 } }), id: "marked" },
      { ...technique({ learning: { progress: 0, successesOverride: null } }), id: "untouched" },
      { ...technique({ learning: {}, masteryLearning: { successesOverride: 4 } }), id: "target" },
      { id: "feat", type: "feat", system: {} },
    ];
    assert.deepEqual(buildModeStamps(items, BLOCKS), [
      { _id: "old", "system.learning.mode": BLOCKS },
      { _id: "target", "system.masteryLearning.mode": BLOCKS },
    ]);
  });
});

describe("training chakra of an attempt", () => {
  const attempt = (rank, attemptMode, total) =>
    buildAttemptResult(LEARNING, technique({ rank }), actor, {
      skillKey: "ckc",
      mode: attemptMode,
      baseState: {},
      total,
      apBonus: 0,
    });

  it("costs at most one day in the standard mode, and still counts all its time", () => {
    const { trainingBlocks, chakraCost, totalChakraSpent } = attempt(3, "standard", 17);
    assert.deepEqual([trainingBlocks, chakraCost, totalChakraSpent], [6, 42, 42]);
    assert.equal(attempt(1, "standard", 22).chakraCost, 21, "half a day costs half a day");
    assert.equal(attempt(3, BLOCKS, 17).chakraCost, 21);
    assert.deepEqual(["standard", BLOCKS].map(requiredTrainingBlocks), [2, 1]);
  });

  it("takes what is left when the pool dropped after the roll", async () => {
    const updates = [];
    const poor = {
      flags: { "naruto-d20": { chakra: { pool: { max: 53, value: 10, temp: 5 } } } },
      update: async (changes) => updates.push(changes),
    };
    const paid = await applyTrainingChakraDeduction(poor, 42);
    assert.deepEqual(paid, { deducted: 15, fromTemp: 5, fromPool: 10, fromGrants: [] });
    assert.deepEqual(Object.values(updates[0]), [0, 0]);
  });
});
