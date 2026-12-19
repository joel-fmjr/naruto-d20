import test from "node:test";
import assert from "node:assert/strict";
import {
  clearBuffLookupCache,
  findBuffByName,
} from "../scripts/features/automation/buffs/application.mjs";

test("world buff search is optional and keeps compendium matches", async (t) => {
  const previousGame = globalThis.game;
  t.after(() => {
    globalThis.game = previousGame;
    clearBuffLookupCache();
  });

  let includeWorldBuffs = false;
  const packs = new Map([
    ["naruto-d20.technique-buffs", { getIndex: async () => [{ _id: "pack", name: "Technique" }] }],
    ["custom.buffs", { getIndex: async () => [{ _id: "custom", name: "Technique (Variant)" }] }],
  ]);
  const worldBuff = { id: "world", name: "Technique", type: "buff" };
  globalThis.game = {
    packs,
    items: [worldBuff, { id: "other", name: "Technique", type: "feat" }],
    settings: {
      get: (_module, key) => (key === "customBuffCompendia" ? "custom.buffs" : includeWorldBuffs),
    },
  };
  clearBuffLookupCache();

  let matches = await findBuffByName("Technique");
  assert.deepEqual(
    matches.exact.map((entry) => entry._id),
    ["pack"],
  );
  assert.deepEqual(
    matches.variants.map((entry) => entry._id),
    ["custom"],
  );

  includeWorldBuffs = true;
  matches = await findBuffByName("Technique");
  assert.deepEqual(
    matches.exact.map((entry) => entry._id),
    ["pack", "world"],
  );
  assert.equal(matches.exact[1].worldItem, worldBuff);
  assert.deepEqual(
    matches.variants.map((entry) => entry._id),
    ["custom"],
  );
});
