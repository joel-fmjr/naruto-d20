import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  dispelCheckBonus,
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
  it("detects the technique flag", () => {
    assert.equal(isDispelCheckTechnique({ system: { automation: { dispelCheck: true } } }), true);
    assert.equal(isDispelCheckTechnique({ system: { automation: {} } }), false);
  });
});
