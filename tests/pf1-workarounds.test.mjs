import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { guardSkillCache } from "../scripts/core/pf1-workarounds.mjs";

/** PF1e 12.1's cache: once generated, a cleared cache is never rebuilt. */
function makePacks() {
  let promise;
  const packs = {
    skills: undefined,
    async generateSkillCache() {
      if (packs.skills) return packs.skills;
      if (promise) return promise;
      promise = Promise.resolve({ acrobatics: { label: "Acrobatics" } });
      packs.skills = await promise;
      return packs.skills;
    },
  };
  return packs;
}

/** What PF1e does when the skills setting changes. */
async function changeSkillSetting(packs) {
  packs.skills = null;
  await packs.generateSkillCache();
}

describe("guardSkillCache", () => {
  it("keeps the cache PF1e's actor migration reads after a setting change", async () => {
    const packs = makePacks();
    guardSkillCache(packs);
    await packs.generateSkillCache();
    await changeSkillSetting(packs);
    assert.equal(packs.skills.acrobatics.label, "Acrobatics");
  });

  it("reproduces the PF1e bug without the guard", async () => {
    const packs = makePacks();
    await packs.generateSkillCache();
    await changeSkillSetting(packs);
    assert.equal(packs.skills, null);
  });

  it("accepts a rebuilt cache and one that existed before the guard", () => {
    const packs = { skills: { a: 1 } };
    guardSkillCache(packs);
    assert.deepEqual(packs.skills, { a: 1 });
    packs.skills = { b: 2 };
    assert.deepEqual(packs.skills, { b: 2 });
  });
});
