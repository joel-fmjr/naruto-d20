import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { getTechniqueLearningMaxAttempts } from "../scripts/features/techniques/learn.mjs";
import { effectivePerformThreshold } from "../scripts/features/techniques/use.mjs";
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
    assert.equal(effectivePerformThreshold(technique("Taijutsu"), actor), 6);
    assert.equal(effectivePerformThreshold(technique("Hachimon Tonkou"), actor), 7);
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
