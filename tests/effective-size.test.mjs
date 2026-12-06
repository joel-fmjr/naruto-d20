import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  applyEffectiveSize,
  EFFECTIVE_SIZE_FLAG,
  qualifiesForEffectiveSize,
} from "../scripts/features/automation/combat/effective-size.mjs";
import { TECHNIQUE_ITEM_TYPE } from "../scripts/core/constants.mjs";

const use = ({ flag = true, actionType = "mwak", type = "weapon", area = "" } = {}) => ({
  shared: {
    rollData: { size: 4, item: { size: 4 } },
    action: {
      actionType,
      area,
      item: { type },
      actor: { itemFlags: { boolean: flag ? { [EFFECTIVE_SIZE_FLAG]: { sources: [] } } : {} } },
    },
  },
});

describe("effective size (Helm Splitter Stance)", () => {
  it("raises size by one for a melee weapon attack when the flag is active", () => {
    const u = use();
    applyEffectiveSize(u);
    assert.equal(u.shared.rollData.size, 5);
    assert.equal(u.shared.rollData.item.size, 5);
  });

  it("applies to armed melee technique attacks", () => {
    const u = use({ type: TECHNIQUE_ITEM_TYPE });
    applyEffectiveSize(u);
    assert.equal(u.shared.rollData.size, 5);
  });

  it("does nothing without the flag", () => {
    const u = use({ flag: false });
    applyEffectiveSize(u);
    assert.equal(u.shared.rollData.size, 4);
  });

  for (const [label, opts] of [
    ["ranged attacks", { actionType: "rwak" }],
    ["save actions", { actionType: "save" }],
    ["area actions", { area: "10 ft. cone" }],
    ["spells", { type: "spell" }],
  ]) {
    it(`ignores ${label}`, () => {
      const u = use(opts);
      applyEffectiveSize(u);
      assert.equal(u.shared.rollData.size, 4);
      assert.equal(qualifiesForEffectiveSize(u.shared.action), false);
    });
  }
});
