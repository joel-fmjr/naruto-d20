import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  dispelCheckBonus,
  dispelCheckModifiers,
  isDispelCheckTechnique,
} from "../scripts/features/techniques/dispel-check.mjs";

const actorWith = (rank) => ({ system: { skills: { ckc: { rank } } } });

describe("dispel check", () => {
  it("adds 1 per Chakra Control rank", () => assert.equal(dispelCheckBonus(actorWith(4)), 4));
  it("caps the bonus at +10", () => assert.equal(dispelCheckBonus(actorWith(14)), 10));
  it("is 0 without ranks or skill", () => {
    assert.equal(dispelCheckBonus(actorWith(0)), 0);
    assert.equal(dispelCheckBonus({ system: { skills: {} } }), 0);
  });
  it("adds +3 with at least 1 rank", () => {
    assert.deepEqual(dispelCheckModifiers(actorWith(1)), [
      { value: 1, labelKey: "NarutoD20.DispelCheck.Bonus" },
      { value: 3, labelKey: "NarutoD20.DispelCheck.Trained" },
    ]);
  });
  it("caps ranks plus the +3 at +10 total", () => {
    const values = (rank) => dispelCheckModifiers(actorWith(rank)).map((m) => m.value);
    assert.deepEqual(values(7), [7, 3]);
    assert.deepEqual(values(8), [8, 2]);
    assert.deepEqual(values(14), [10]);
  });
  it("has no modifiers without ranks", () => {
    assert.deepEqual(dispelCheckModifiers(actorWith(0)), []);
  });
  it("detects the technique flag", () => {
    assert.equal(isDispelCheckTechnique({ system: { automation: { dispelCheck: true } } }), true);
    assert.equal(isDispelCheckTechnique({ system: { automation: {} } }), false);
  });
});
