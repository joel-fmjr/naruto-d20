import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import {
  guardSkillCache,
  keepCustomSkills,
  keepImplicitCriticals,
} from "../scripts/core/pf1-workarounds.mjs";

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

/** How PF1e 12.1 loads an item's actions, and what it leaves of them when it saves. */
function makeModels() {
  class ActionItemModel {
    static migrateData(source) {
      if (Array.isArray(source.actions)) {
        source.actions = Object.fromEntries(source.actions.map((a, i) => [`action${i}`, a]));
        source._pending = { actions: true };
      }
      source.migratedBy = this.name;
      return source;
    }
    static pruneData(source) {
      for (const { ability } of Object.values(source.actions)) {
        if (ability && !ability.critRange) delete ability.critMult;
      }
    }
  }
  class WeaponModel extends ActionItemModel {
    static migrateData(source) {
      return super.migrateData(source);
    }
  }
  return { ActionItemModel, WeaponModel };
}

/** The critical that is left after PF1e has loaded and saved a weapon. */
function savedCritical(actions, { guard = true } = {}) {
  const { ActionItemModel, WeaponModel } = makeModels();
  if (guard) keepImplicitCriticals(ActionItemModel);
  const system = WeaponModel.migrateData({ actions });
  WeaponModel.pruneData(system);
  const { critRange, critMult } = Object.values(system.actions)[0].ability ?? {};
  return [critRange, critMult];
}

const v11Actions = (name) =>
  JSON.parse(readFileSync(new URL(`fixtures/v11/${name}.json`, import.meta.url), "utf8")).system
    .actions;
const attack = (ability) => [{ _id: "a", name: "Attack", actionType: "mwak", ability }];

describe("keepImplicitCriticals", () => {
  it("keeps the ×3 of a v11 weapon that stored no threat range", () => {
    assert.deepEqual(savedCritical(v11Actions("weapon-implicit-range")), [20, 3]);
  });

  it("reproduces the PF1e bug without the fix", () => {
    const actions = v11Actions("weapon-implicit-range");
    assert.deepEqual(savedCritical(actions, { guard: false }), [undefined, undefined]);
  });

  it("lets a v11 weapon that stored no critical at all still threaten on a 20", () => {
    assert.equal(savedCritical(v11Actions("weapon-implicit-critical"))[0], 20);
    assert.equal(savedCritical(attack(undefined))[0], 20);
  });

  it("leaves a stored range alone, including one that turns criticals off", () => {
    assert.deepEqual(savedCritical(attack({ critRange: 20, critMult: 2 })), [20, 2]);
    assert.deepEqual(savedCritical(attack({ critRange: 18, critMult: 3 })), [18, 3]);
    assert.equal(savedCritical(attack({ critRange: null }))[0], null);
    assert.equal(savedCritical(attack({ critRange: 0 }))[0], 0);
  });

  it("never touches actions PF1e 12 has already saved", () => {
    const saved = { a: attack({ damage: "str" })[0] };
    assert.deepEqual(savedCritical(saved), [undefined, undefined]);
  });

  it("still runs PF1e's own conversion for the item's own type", () => {
    const { ActionItemModel, WeaponModel } = makeModels();
    keepImplicitCriticals(ActionItemModel);
    assert.equal(WeaponModel.migrateData({ actions: [] }).migratedBy, "WeaponModel");
    assert.equal(WeaponModel.migrateData({}).migratedBy, "WeaponModel");
  });
});

describe("keepCustomSkills", () => {
  function convert(skills) {
    class BaseCharacterModel {
      static migrateData(source) {
        if (source.skills) source._pending = { skills: source.skills };
        source.migratedBy = this.name;
        return source;
      }
    }
    class NPCModel extends BaseCharacterModel {}
    keepCustomSkills(BaseCharacterModel);
    const source = NPCModel.migrateData(skills === undefined ? {} : { skills });
    assert.equal(source.migratedBy, "NPCModel");
    return source._pending?.skills;
  }

  it("gives a subskill whose ID starts with a capital one that PF1e accepts", () => {
    const ninja = { name: "Profession (Ninja)", rank: 6, ability: "wis" };
    const { pro } = convert({ pro: { rank: 0, subSkills: { ProfessionNinja: ninja } } });
    assert.deepEqual(pro.subSkills, { professionNinja: ninja });
  });

  it("keeps valid IDs, their order and the other subskills", () => {
    const subSkills = { crf1: { rank: 1 }, Smith: { rank: 2 }, wind_inst: { rank: 3 } };
    const { crf } = convert({ crf: { subSkills } });
    assert.deepEqual(Object.entries(crf.subSkills), [
      ["crf1", { rank: 1 }],
      ["smith", { rank: 2 }],
      ["wind_inst", { rank: 3 }],
    ]);
  });

  it("never merges two subskills into one", () => {
    const { pro } = convert({
      pro: { subSkills: { Ninja: { rank: 1 }, ninja: { rank: 2 }, 忍者: { rank: 3 } } },
    });
    assert.deepEqual(pro.subSkills, {
      ninja2: { rank: 1 },
      ninja: { rank: 2 },
      custom: { rank: 3 },
    });
  });

  it("gives a custom skill of its own a valid ID too, never one of PF1e's", () => {
    const skills = convert({ per: { rank: 1 }, Ninja: { rank: 4, custom: true }, Acr: { rank: 2 } });
    assert.deepEqual(skills, {
      per: { rank: 1 },
      ninja: { rank: 4, custom: true },
      acr2: { rank: 2 },
    });
  });

  it("accepts actors without skills, empty skills and updates that remove one", () => {
    assert.equal(convert(undefined), undefined);
    assert.deepEqual(convert({ pro: null, per: { rank: 1 }, crf: { subSkills: { Gone: null } } }), {
      pro: null,
      per: { rank: 1 },
      crf: { subSkills: { gone: null } },
    });
  });
});
