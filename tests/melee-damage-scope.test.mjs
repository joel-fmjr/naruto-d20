import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { stripMeleeDamageFromNonMeleeTechnique } from "../scripts/features/automation/combat/melee-damage-scope.mjs";
import { TECHNIQUE_ITEM_TYPE } from "../scripts/core/constants.mjs";

const mk = () => [
  { target: "mdamage", formula: "4" },
  { target: "damage", formula: "1" },
  { target: "mdamage", formula: "2" },
];

describe("melee damage scope for technique actions", () => {
  for (const actionType of ["save", "spellsave", "other"]) {
    it(`drops mdamage from a ${actionType} technique action`, () => {
      const changes = mk();
      stripMeleeDamageFromNonMeleeTechnique(
        { actionType, item: { type: TECHNIQUE_ITEM_TYPE } },
        changes,
      );
      assert.deepEqual(changes, [{ target: "damage", formula: "1" }]);
    });
  }

  it("keeps mdamage on a melee attack technique", () => {
    const changes = mk();
    stripMeleeDamageFromNonMeleeTechnique(
      { actionType: "mwak", item: { type: TECHNIQUE_ITEM_TYPE } },
      changes,
    );
    assert.equal(changes.length, 3);
  });

  it("leaves non-technique items alone", () => {
    const changes = mk();
    stripMeleeDamageFromNonMeleeTechnique(
      { actionType: "save", item: { type: "weapon" } },
      changes,
    );
    assert.equal(changes.length, 3);
  });
});
