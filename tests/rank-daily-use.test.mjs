import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import { ensureRankMasteryDailyUse } from "../scripts/features/automation/ranks/buffs.mjs";

describe("ensureRankMasteryDailyUse", () => {
  let original;
  beforeEach(() => {
    original = globalThis.foundry;
    globalThis.foundry = { utils: { isEmpty: (value) => !Object.keys(value).length } };
  });
  afterEach(() => {
    if (original === undefined) delete globalThis.foundry;
    else globalThis.foundry = original;
  });

  const makeItem = (uses, mastery = 5) => ({
    name: "SHODAN JOURYOKU",
    system: { mastery, uses },
    updates: [],
    async update(data) {
      this.updates.push(data);
    },
  });

  it("stores the daily free use in PF1e v12's fields", async () => {
    const item = makeItem({});
    await ensureRankMasteryDailyUse(item);
    assert.deepEqual(item.updates, [
      {
        "system.uses.per": "day",
        "system.uses.maxFormula": "1",
        "system.uses.cost": "0",
        "system.uses.value": 1,
      },
    ]);
  });

  it("does not write again once stored, or below the required mastery", async () => {
    const stored = makeItem({ per: "day", maxFormula: "1", max: 1, cost: "0", value: 0 });
    await ensureRankMasteryDailyUse(stored);
    const unmastered = makeItem({}, 4);
    await ensureRankMasteryDailyUse(unmastered);
    assert.deepEqual([...stored.updates, ...unmastered.updates], []);
  });
});
