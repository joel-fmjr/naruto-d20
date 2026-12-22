import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  dispelCheckBonus,
  dispelCheckCap,
  dispelCheckModifiers,
  dispelTrainedBonus,
  isDispelCheckTechnique,
} from "../scripts/features/techniques/dispel-check.mjs";
import { techniqueSkillCheckKey } from "../scripts/features/techniques/skill-check.mjs";

const actorWith = (rank, level = 20) => ({
  system: { details: { level: { value: level } }, skills: { ckc: { rank } } },
});

describe("dispel check", () => {
  it("adds 1 per Chakra Control rank", () => assert.equal(dispelCheckBonus(actorWith(4)), 4));
  it("caps the bonus at +10", () => assert.equal(dispelCheckBonus(actorWith(14)), 10));
  it("is 0 without ranks or skill", () => {
    assert.equal(dispelCheckBonus(actorWith(0)), 0);
    assert.equal(dispelCheckBonus({ system: { skills: {} } }), 0);
  });
  it("adds +3 with the maximum ranks for the level", () => {
    assert.deepEqual(dispelCheckModifiers(actorWith(7, 7)), [
      { value: 7, labelKey: "NarutoD20.DispelCheck.Bonus" },
      { value: 3, labelKey: "NarutoD20.DispelCheck.Trained" },
    ]);
  });
  it("lowers the trained bonus by 1 per rank below the level", () => {
    assert.equal(dispelTrainedBonus(actorWith(7, 7)), 3);
    assert.equal(dispelTrainedBonus(actorWith(6, 7)), 2);
    assert.equal(dispelTrainedBonus(actorWith(5, 7)), 1);
    assert.equal(dispelTrainedBonus(actorWith(4, 7)), 0);
    assert.equal(dispelTrainedBonus(actorWith(1, 7)), 0);
  });
  it("omits the trained modifier when ranks are 3 or more below the level", () => {
    assert.deepEqual(dispelCheckModifiers(actorWith(4, 7)), [
      { value: 4, labelKey: "NarutoD20.DispelCheck.Bonus" },
    ]);
  });
  it("gives no trained bonus when the level is unknown", () => {
    assert.equal(dispelTrainedBonus({ system: { skills: { ckc: { rank: 5 } } } }), 0);
  });
  it("caps ranks plus the trained bonus at +10 total", () => {
    const values = (rank) => dispelCheckModifiers(actorWith(rank, rank)).map((m) => m.value);
    assert.deepEqual(values(7), [7, 3]);
    assert.deepEqual(values(8), [8, 2]);
    assert.deepEqual(values(14), [10]);
  });
  it("has no modifiers without ranks", () => {
    assert.deepEqual(dispelCheckModifiers(actorWith(0)), []);
  });
  it("raises the cap for Genjutsu Joukai: +15, +2 per mastery step", () => {
    const joukai = (mastery) => ({
      system: { mastery, automation: { dispelBonusCap: 15, dispelCapPerMastery: 2 } },
    });
    assert.equal(dispelCheckCap(joukai(0)), 15);
    assert.equal(dispelCheckCap(joukai(3)), 21);
    assert.equal(dispelCheckCap(joukai(5)), 25);
    assert.equal(dispelCheckCap({ system: { automation: {} } }), 10);
  });
  it("applies the higher cap to ranks and the trained bonus", () => {
    const values = (rank, cap) =>
      dispelCheckModifiers(actorWith(rank, rank), cap).map((m) => m.value);
    assert.deepEqual(values(12, 15), [12, 3]);
    assert.deepEqual(values(14, 15), [14, 1]);
    assert.deepEqual(values(20, 15), [15]);
  });
  it("detects the technique flag", () => {
    assert.equal(isDispelCheckTechnique({ system: { automation: { dispelCheck: true } } }), true);
    assert.equal(isDispelCheckTechnique({ system: { automation: {} } }), false);
  });
});

describe("technique skill check", () => {
  it("reads the configured skill key", () => {
    assert.equal(
      techniqueSkillCheckKey({ system: { automation: { skillCheck: " blf " } } }),
      "bluff",
    );
  });
  it("is empty when unset", () => {
    assert.equal(techniqueSkillCheckKey({ system: { automation: {} } }), "");
    assert.equal(techniqueSkillCheckKey({}), "");
  });
});
