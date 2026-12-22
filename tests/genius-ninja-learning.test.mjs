import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { attemptLearnTechnique } from "../scripts/features/techniques/learn.mjs";

// Stop the flow at the skill requirement to observe whether the rank gate passed.
globalThis.game = {
  settings: { get: () => false },
  i18n: { format: (key) => key, localize: (key) => key },
};
globalThis.pf1 = { config: { skills: {}, bonusTypes: {} } };

async function notificationFor({ rank, discipline = "Taijutsu", genius = {}, level = 5 }) {
  const messages = [];
  globalThis.ui = { notifications: { warn: (message) => messages.push(message), info: () => {} } };
  const actor = {
    name: "Ninja",
    isOwner: true,
    flags: {
      "naruto-d20": {
        learn: Object.fromEntries(
          Object.entries(genius).map(([key, rankBonus]) => [key, { rankBonus }]),
        ),
      },
    },
    system: { details: { level: { value: level } }, skills: {} },
  };
  const item = { name: "Technique", actor, system: { rank, discipline, learning: {} } };
  await attemptLearnTechnique(item);
  return messages[0];
}

describe("Genius Ninja learning rank limit", () => {
  it("keeps the usual rank limit without the feat selection", async () => {
    assert.equal(await notificationFor({ rank: 6 }), "NarutoD20.Notifications.RankTooHigh");
    assert.equal(await notificationFor({ rank: 5 }), "NarutoD20.Notifications.SkillRankRequired");
  });

  it("allows one extra rank only for selected disciplines", async () => {
    const genius = { tai: 1, gnj: 1 };
    assert.equal(
      await notificationFor({ rank: 6, genius }),
      "NarutoD20.Notifications.SkillRankRequired",
    );
    assert.equal(
      await notificationFor({ rank: 6, discipline: "Genjutsu", genius }),
      "NarutoD20.Notifications.SkillRankRequired",
    );
    assert.equal(
      await notificationFor({ rank: 6, discipline: "Ninjutsu", genius }),
      "NarutoD20.Notifications.RankTooHigh",
    );
    assert.equal(await notificationFor({ rank: 7, genius }), "NarutoD20.Notifications.RankTooHigh");
  });

  it("does not grant an extra rank to unrelated or deselected disciplines", async () => {
    assert.equal(
      await notificationFor({ rank: 6, genius: { tai: 0 } }),
      "NarutoD20.Notifications.RankTooHigh",
    );
    assert.equal(
      await notificationFor({ rank: 6, discipline: "Hachimon Tonkou", genius: { tai: 1 } }),
      "NarutoD20.Notifications.RankTooHigh",
    );
  });
});

describe("maximum learning rank change targets", () => {
  it("registers a separate target for each discipline with the PF1 change hook", async () => {
    const { registerActorDataHooks } = await import("../scripts/lifecycle/actor-data.mjs");
    const callbacks = {};
    globalThis.Hooks = {
      on: (name, callback) => {
        callbacks[name] = callback;
      },
    };
    registerActorDataHooks();
    for (const [target, key] of [
      ["Ckc", "ckc"],
      ["Fui", "fui"],
      ["Gnj", "gnj"],
      ["Nin", "nin"],
      ["Tai", "tai"],
    ]) {
      const paths = [];
      callbacks["pf1.change.targets"](`learnRank${target}`, paths, { actor: {} });
      assert.deepEqual(paths, [`flags.naruto-d20.learn.${key}.rankBonus`]);
    }
  });

  it("resets derived bonuses on preparation so disabled or removed feats stop applying", async () => {
    const { prepareBaseActorData } =
      await import("../scripts/features/actor-stats/derived-data.mjs");
    const actor = {
      type: "character",
      flags: { "naruto-d20": { learn: { tai: { rankBonus: 1, miscBonus: 4 } } } },
    };
    prepareBaseActorData(actor);
    assert.equal(actor.flags["naruto-d20"].learn.tai.rankBonus, 0);
    assert.equal(actor.flags["naruto-d20"].learn.tai.miscBonus, 4);
  });
});
