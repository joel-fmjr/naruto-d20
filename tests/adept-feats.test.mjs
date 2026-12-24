import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { getTechniqueLearningMaxAttempts } from "../scripts/features/techniques/learn.mjs";
import { buildPerformHint } from "../scripts/features/techniques/sheet-context.mjs";
import { performRequirement } from "../scripts/features/techniques/use.mjs";
import { expandOccupationFeatOptions } from "../scripts/data/item-grants.mjs";

const actor = {
  system: { abilities: { str: { mod: 2 } }, skills: { tai: { ability: "str", rank: 4 } } },
  flags: { "naruto-d20": { learn: { tai: { attemptsBonus: 1, performThresholdBonus: 1 } } } },
};
const technique = (discipline) => ({ system: { discipline, derived: { skillThreshold: 7 } } });

describe("discipline-specific feat effects", () => {
  it("adds learning attempts only to techniques of the matching discipline", () => {
    assert.equal(getTechniqueLearningMaxAttempts(technique("Taijutsu"), actor, "tai"), 6);
    assert.equal(getTechniqueLearningMaxAttempts(technique("Hachimon Tonkou"), actor, "tai"), 5);
  });
  it("lowers the threshold by one only for the matching discipline", () => {
    assert.equal(performRequirement(technique("Taijutsu"), actor).threshold, 6);
    assert.equal(performRequirement(technique("Ninjutsu"), actor).threshold, 7);
    assert.equal(performRequirement(technique("Hachimon Tonkou"), actor).automatic, true);
  });
  it("shows on the sheet the same answer that using the technique gives", () => {
    const hint = (owner, skillThreshold, masteryPerform = 0) =>
      buildPerformHint({
        actor: owner,
        system: {
          discipline: "Taijutsu",
          derived: { skillThreshold, masteryPerform, performDC: 21 },
        },
      });
    const plain = { ...actor, flags: {} };
    assert.equal(hint(plain, 5), "Ranks 4/5 — must roll vs DC 21.");
    assert.equal(hint(actor, 5), "Ranks 4/4 — auto-perform.");
    assert.equal(hint(actor, 6), "Ranks 4/5 — must roll vs DC 21.");
    assert.equal(hint(actor, 6, 1), "Ranks 4+1/5 — auto-perform.");
    assert.equal(hint(null, 5), "Equip on an actor to use.");
  });
  it("expands the old occupation choice into all five variants", () => {
    const options = expandOccupationFeatOptions(["Genin", "Genius Ninja"]);
    assert.equal(options.length, 6);
    assert.ok(options.includes("GENIUS NINJA (Taijutsu)"));
    assert.ok(options.includes("GENIUS NINJA (Chakra Control)"));
  });
  it("configures each existing Adept with its four corresponding effects", () => {
    for (const [name, key] of [
      ["TAIJUTSU", "tai"],
      ["NINJUTSU", "nin"],
      ["GENJUTSU", "gnj"],
      ["FUINJUTSU", "fui"],
    ]) {
      const file = readdirSync("packs/_source/feats").find((entry) =>
        entry.startsWith(`${name}_ADEPT_`),
      );
      const feat = JSON.parse(readFileSync(`packs/_source/feats/${file}`));
      const suffix = key[0].toUpperCase() + key.slice(1);
      assert.deepEqual(
        Object.values(feat.system.changes).map(({ target, formula }) => [target, formula]),
        [
          [`skill.${key}`, "2"],
          [`techDc${suffix}`, "1"],
          [`learnAttempts${suffix}`, "1"],
          [`performThreshold${suffix}`, "1"],
        ],
      );
    }
  });
});
