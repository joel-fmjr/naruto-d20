import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import { ClassicLevel } from "classic-level";

import { compareWorlds, readWorld } from "../tools/compare-worlds.mjs";

const ACTOR = "actorAAAAAAAAAAA";
const ITEM = "itemAAAAAAAAAAAA";
const V11 = { systemVersion: "11.11" };
const V12 = { systemVersion: "12.1" };
const actorKey = `!actors!${ACTOR}`;
const itemKey = (id = ITEM) => `!actors.items!${ACTOR}.${id}`;

/** A world with one actor. `items` maps an item ID to its data. */
function world(stats, { actor = {}, items = {}, rest = {} } = {}) {
  const docs = {
    [actorKey]: {
      _id: ACTOR,
      name: "Sample",
      type: "character",
      flags: {},
      system: {},
      items: Object.keys(items),
      _stats: stats,
      ...actor,
    },
    ...rest,
  };
  for (const [id, item] of Object.entries(items)) {
    docs[itemKey(id)] = {
      _id: id,
      name: "Thing",
      type: "loot",
      flags: {},
      system: {},
      _stats: stats,
      ...item,
    };
  }
  return docs;
}
const compare = (before, after) => compareWorlds(world(V11, before), world(V12, after));
const unexpected = (before, after) => compare(before, after).unexpected;
const explained = (before, after) => [...compare(before, after).explained.keys()].join("\n");

function assertOnly(found, pattern) {
  assert.equal(found.length, 1, found.join("\n"));
  assert.match(found[0], pattern);
}
const item = (type, was, is) => [
  { items: { [ITEM]: { type, system: was } } },
  { items: { [ITEM]: { type, system: is } } },
];

describe("compareWorlds", () => {
  it("counts documents by collection and type, and finds nothing in equal worlds", () => {
    const same = { items: { [ITEM]: {} } };
    const { counts, unexpected: found } = compare(same, same);
    assert.deepEqual(found, []);
    assert.deepEqual(counts.get("actors.items: loot"), [1, 1]);
    assert.deepEqual(counts.get("actors: character"), [1, 1]);
  });

  it("reports documents that are gone, renamed or new in any collection", () => {
    const journal = (name) => ({ rest: { "!journal!j": { _id: "j", name, _stats: V11 } } });
    assertOnly(unexpected(journal("Notes"), {}), /journal.*Notes.*missing/);
    assertOnly(unexpected({}, journal("Notes")), /journal.*Notes.*new/);
    assertOnly(unexpected(journal("Notes"), journal("Other")), /name.*Notes.*Other/);
    assertOnly(unexpected({ items: { [ITEM]: {} } }, {}), /Sample.*Thing.*missing/);
  });

  it("reports a changed number and a lost one, with the actor's name", () => {
    assertOnly(
      unexpected(...item("loot", { quantity: 3 }, { quantity: 2 })),
      /Sample.*Thing.*system\.quantity: 3 → 2/,
    );
    assertOnly(unexpected(...item("loot", { quantity: 3 }, {})), /quantity: 3 → nothing/);
    assertOnly(
      unexpected(
        { actor: { system: { abilities: { str: { value: 18 } } } } },
        { actor: { system: { abilities: { str: { value: 10 } } } } },
      ),
      /abilities\.str\.value: 18 → 10/,
    );
  });

  it("accepts empty values that v12 leaves out, but not values that appear", () => {
    const empty = { a: "", b: 0, c: null, d: false, e: [], f: {} };
    assert.deepEqual(unexpected(...item("loot", empty, {})), []);
    assertOnly(unexpected(...item("loot", {}, { quantity: 9 })), /quantity: nothing → 9/);
  });

  it("explains a dropped default, but not the opposite value", () => {
    const was = { equipped: true, held: "1h" };
    assert.deepEqual(
      unexpected(...item("weapon", { ...was, subType: "simple" }, { subType: "simple" })),
      [],
    );
    assert.match(explained(...item("loot", was, {})), /default/);
    // v12 reads a missing `equipped` as true.
    assertOnly(unexpected(...item("loot", { equipped: false }, {})), /equipped: false → nothing/);
    assertOnly(unexpected(...item("loot", { held: "2h" }, {})), /held/);
  });

  it("follows a value to its new place and reports it when it is not there", () => {
    assert.deepEqual(
      unexpected(...item("loot", { price: 5 }, { price: { base: 5, unit: "gp" } })),
      [],
    );
    assertOnly(unexpected(...item("loot", { price: 5 }, { price: { base: 4 } })), /price/);
    const properties = { fin: true, mnk: false };
    const weapon = (system) => ({ subType: "simple", ...system });
    assert.deepEqual(
      unexpected(...item("weapon", weapon({ properties }), weapon({ properties: ["fin"] }))),
      [],
    );
    assertOnly(
      unexpected(...item("weapon", weapon({ properties }), weapon({ properties: [] }))),
      /properties.*fin/,
    );
  });

  it("compares learning, mastery, chakra and module flags", () => {
    const technique = (learned, mastery) => ({
      type: "naruto-d20.technique",
      system: { learning: { learned }, mastery },
    });
    const flags = (value) => ({ "naruto-d20": { chakra: { pool: { value } } } });
    assertOnly(
      unexpected(
        { items: { [ITEM]: technique(true, 2) } },
        { items: { [ITEM]: technique(false, 2) } },
      ),
      /learning\.learned: true → false/,
    );
    assertOnly(
      unexpected(
        { items: { [ITEM]: technique(true, 2) } },
        { items: { [ITEM]: technique(true, 1) } },
      ),
      /mastery: 2 → 1/,
    );
    assertOnly(
      unexpected({ actor: { flags: flags(12) } }, { actor: { flags: flags(0) } }),
      /module flags/,
    );
  });

  it("explains the defaults our model writes into a technique, only where it had none", () => {
    const technique = (system) => ({ type: "naruto-d20.technique", system });
    const now = { [ITEM]: technique({ automation: { dispelBonusCap: 10 } }) };
    assert.deepEqual(unexpected({ items: { [ITEM]: technique({}) } }, { items: now }), []);
    const custom = { [ITEM]: technique({ automation: { dispelBonusCap: 5 } }) };
    assertOnly(unexpected({ items: custom }, { items: now }), /dispelBonusCap: 5 → 10/);
  });

  it("accepts a token's deleted copy of a skill, but not of anything else", () => {
    const key = `!scenes.tokens.delta.items!s.t.d.${ITEM}`;
    const deleted = (type) => ({
      items: { [ITEM]: { type, system: { identifier: "nin" } } },
      rest: {
        "!scenes.tokens!s.t": { _id: "t", name: "Guard", actorId: ACTOR },
        [key]: { _id: ITEM, _tombstone: true },
      },
    });
    const without = (world) => ({
      ...world,
      rest: { "!scenes.tokens!s.t": world.rest["!scenes.tokens!s.t"] },
    });
    assert.deepEqual(unexpected(without(deleted("skill")), deleted("skill")), []);
    assertOnly(unexpected(without(deleted("loot")), deleted("loot")), /Guard.*new/);
  });

  it("explains the start of a buff only when it no longer matters or its effect has it", () => {
    const buff = (system) =>
      item(
        "buff",
        { active: true, duration: { value: "1", start: 100 }, ...system },
        {
          active: system?.active ?? true,
          duration: { value: "1" },
        },
      );
    assertOnly(unexpected(...buff()), /duration\.start: 100 → nothing/);
    assert.deepEqual(unexpected(...buff({ active: false })), []);
  });

  describe("values that became items", () => {
    const skill = (identifier, rank, extra = {}) => ({
      name: identifier,
      type: "skill",
      system: { identifier, rank, ...extra },
    });

    it("finds every skill rank, subskills included", () => {
      const skills = {
        nin: { rank: 7 },
        ath: { rank: 5 },
        pro: { rank: 0, subSkills: { Smith: { name: "Smith", rank: 6 } } },
      };
      const items = {
        s1: skill("nin", 7),
        s2: skill("athletics", 5),
        s3: { ...skill("smith", 6, { grouping: "profession" }), name: "Smith" },
      };
      const before = { actor: { system: { skills } } };
      assert.deepEqual(unexpected(before, { items }), []);
      assertOnly(unexpected(before, { items: { ...items, s1: skill("nin", 6) } }), /nin.*7 → 6/);
      const { s3: _gone, ...others } = items;
      assertOnly(unexpected(before, { items: others }), /pro\.Smith.*6 → nothing/);
    });

    it("finds speeds on the movement item or on the race", () => {
      const before = (items) => ({
        actor: { system: { attributes: { speed: { land: { base: 30 }, swim: { base: 20 } } } } },
        items,
      });
      const change = (target, formula) => ({ _id: target, target, formula, operator: "set" });
      const movement = {
        name: "Race (Movement)",
        type: "feat",
        system: {
          subType: "misc",
          changes: { a: change("landSpeed", "30"), b: change("swimSpeed", "20") },
        },
      };
      assert.deepEqual(unexpected(before(), { items: { m: movement } }), []);
      const race = { r: { type: "race", system: { speeds: { land: 30, swim: 20 } } } };
      assert.deepEqual(unexpected(before(race), { items: race }), []);
      assert.equal(unexpected(before(), {}).length, 2);
    });

    it("finds natural armor, spell resistance and notes on the bonus item", () => {
      const attributes = { naturalAC: 4, sr: { formula: "18" }, saveNotes: "Brave" };
      const bonus = {
        name: "Arbitrary Bonuses",
        type: "feat",
        system: {
          subType: "misc",
          changes: {
            a: { _id: "a", target: "nac", formula: "4" },
            b: { _id: "b", target: "spellResist", formula: "18" },
          },
          contextNotes: { n: { target: "allSavingThrows", text: "Brave" } },
        },
      };
      const before = { actor: { system: { attributes } } };
      assert.deepEqual(unexpected(before, { items: { b: bonus } }), []);
      assert.equal(unexpected(before, {}).length, 3);
    });

    it("reports an unknown new item", () => {
      assertOnly(unexpected({}, { items: { x: { name: "Copy" } } }), /Copy.*new/);
    });
  });

  describe("unlinked tokens", () => {
    const token = (system, name = "Guard") => ({
      rest: {
        "!scenes.tokens!s.t": { _id: "t", name, actorId: ACTOR, _stats: V11 },
        "!scenes.tokens.delta!s.t.d": { _id: "d", system, items: [], flags: {} },
      },
    });
    const actor = { system: { abilities: { str: { value: 14 } } } };

    it("accepts values copied from the base actor and reports different ones", () => {
      const copied = token({ abilities: { str: { value: 14 } } });
      assert.deepEqual(unexpected({ actor, ...token({}) }, { actor, ...copied }), []);
      const other = token({ abilities: { str: { value: 10 } } });
      assertOnly(unexpected({ actor, ...token({}) }, { actor, ...other }), /Guard.*str\.value/);
    });

    it("looks for a token's own ranks on its own and inherited skills", () => {
      const before = { actor, ...token({ skills: { nin: { rank: 3 } } }) };
      const inherited = {
        actor,
        items: { s1: { type: "skill", system: { identifier: "nin", rank: 3 } } },
      };
      assert.deepEqual(unexpected(before, { ...inherited, ...token({}) }), []);
      assertOnly(unexpected(before, { actor, ...token({}) }), /Guard.*nin.*3 → nothing/);
    });
  });

  it("compares what an effect does and when it began", () => {
    const key = `!actors.items.effects!${ACTOR}.${ITEM}.e`;
    const effect = (data) => ({
      items: { [ITEM]: {} },
      rest: { [key]: { _id: "e", name: "Buff", ...data } },
    });
    const was = { disabled: false, duration: { seconds: 60, startTime: 100, startRound: 2 } };
    const is = { duration: { value: 60, units: "seconds" }, start: { time: 100, round: 2 } };
    assert.deepEqual(unexpected(effect(was), effect({ ...is, disabled: false })), []);
    assertOnly(unexpected(effect(was), effect({ ...is, disabled: true })), /disabled/);
    assertOnly(
      unexpected(effect(was), effect({ ...is, duration: { value: 30, units: "seconds" } })),
      /seconds: 60 → 30/,
    );
  });

  it("accepts an inherited item deleted from a token, unless it came back", () => {
    const key = `!scenes.tokens.delta.items!s.t.d.${ITEM}`;
    const deleted = { rest: { [key]: { _id: ITEM, _tombstone: true } } };
    assert.deepEqual(unexpected(deleted, deleted), []);
    const back = { rest: { [key]: { _id: ITEM, name: "Thing", type: "loot", system: {} } } };
    assertOnly(unexpected(deleted, back), /deleted on one side/);
  });

  it("reports data PF1e has not converted", () => {
    const pending = { _pending: { actions: true } };
    assertOnly(unexpected(...item("loot", {}, pending)), /not converted/);
  });

  describe("actions", () => {
    const base = { _id: "a", name: "Atk", actionType: "rsak", ability: { critRange: 20 } };
    const action = (was, is) =>
      item(
        "spell",
        { actions: [{ ...base, ...was }] },
        { actions: { a: { ...base, ability: { critRange: 20, critMult: 2 }, ...is } } },
      );

    it("reports a lost range, save, duration, cost, bonus or extra attack", () => {
      const lost = {
        range: { units: "ft", value: "60" },
        save: { dc: "20", type: "ref" },
        duration: { units: "round", value: "5" },
        attackBonus: "4",
        uses: { autoDeductChargesCost: "3" },
        extraAttacks: { type: "standard", manual: [{ formula: "-5" }] },
        conditionals: [{ _id: "c", name: "Rage", modifiers: [{ _id: "m", formula: "2" }] }],
      };
      for (const [key, value] of Object.entries(lost)) {
        const found = unexpected(...action({ [key]: value }, {}));
        assert.ok(found.length && found.every((line) => line.includes("Atk")), `${key} is ignored`);
      }
    });

    it("reports the lost critical of a ray", () => {
      assertOnly(unexpected(...action({}, { ability: {} })), /actions/);
    });

    it("follows renamed fields and accepts the defaults v12 leaves out", () => {
      const was = {
        measureTemplate: { type: "ray", size: "30" },
        uses: { autoDeductChargesCost: "3" },
        activation: { cost: 1, type: "standard" },
        naturalAttack: { primary: true },
        conditionals: [
          { _id: "c", name: "Rage", default: false, modifiers: [{ _id: "m", formula: "2" }] },
        ],
      };
      const is = {
        areaTemplate: { type: "line", size: "30" },
        uses: { cost: "3" },
        activation: { type: "standard" },
        conditionals: {
          c: { _id: "c", name: "Rage", modifiers: { m: { _id: "m", formula: "2" } } },
        },
      };
      assert.deepEqual(unexpected(...action(was, is)), []);
      assertOnly(
        unexpected(...action({ activation: { cost: 3 } }, {})),
        /activation\.cost: 3 → nothing/,
      );
    });
  });

  it("reports a custom skill that is gone, renamed or uses another ability, at rank 0 too", () => {
    const lore = { rank: 0, name: "Clan lore", ability: "wis", custom: true };
    const before = { actor: { system: { skills: { lore1: lore } } } };
    const after = (name, ability) => ({
      items: { s: { name, type: "skill", system: { identifier: "lore1", ability } } },
    });
    assert.deepEqual(unexpected(before, after("Clan lore", "wis")), []);
    assertOnly(unexpected(before, {}), /lore1.*missing/);
    assertOnly(unexpected(before, after("Lore", "wis")), /lore1 name/);
    assertOnly(unexpected(before, after("Clan lore", "int")), /lore1 ability/);
  });

  it("reports a bonus that still points at the old ID of a custom subskill", () => {
    const skills = { pro: { subSkills: { Ninja: { name: "Ninja", rank: 6 } } } };
    const feat = (changes) => ({ name: "Feat", type: "feat", system: { changes } });
    const bonus = (target) => ({ _id: "c", formula: "2", target });
    const ninja = {
      name: "Ninja",
      type: "skill",
      system: { identifier: "ninja", grouping: "profession", rank: 6 },
    };
    const before = {
      actor: { system: { skills } },
      items: { f: feat([bonus("skill.pro.Ninja")]) },
    };
    const after = (target) => ({ items: { f: feat({ c: bonus(target) }), s: ninja } });
    assert.deepEqual(unexpected(before, after("skill.profession.ninja")), []);
    assertOnly(unexpected(before, after("skill.profession.Ninja")), /Feat.*changes/);
  });

  it("reports a zero that v12 would read as another number", () => {
    assertOnly(unexpected(...item("loot", { quantity: 0 }, {})), /quantity: 0 → nothing/);
    assertOnly(unexpected(...item("loot", { sellMultiplier: 0 }, {})), /sellMultiplier: 0/);
    const actor = { system: { abilities: { int: { value: 0 } } } };
    assertOnly(unexpected({ actor }, {}), /int\.value: 0 → nothing/);
  });

  it("compares a token's link, visibility and its own energy resistance", () => {
    const token = (data, system = {}) => ({
      rest: {
        "!scenes.tokens!s.t": { _id: "t", name: "Guard", actorId: ACTOR, ...data },
        "!scenes.tokens.delta!s.t.d": { _id: "d", system, items: [], flags: {} },
      },
    });
    assertOnly(unexpected(token({ actorLink: true }), token({})), /Guard.*actorLink/);
    assertOnly(unexpected(token({ hidden: true }), token({})), /Guard.*hidden/);
    const fire = { traits: { eres: { value: [{ amount: 10, types: ["fire"] }] } } };
    assertOnly(unexpected(token({}, fire), token({})), /Guard.*energy resistance/);
    // PF1e copies the base actor's into the token.
    const converted = { traits: { eres: [{ formula: "10", types: ["fire"] }] } };
    const base = { actor: { system: fire } };
    const now = { actor: { system: converted } };
    assert.deepEqual(
      unexpected({ ...base, ...token({}) }, { ...now, ...token({}, converted) }),
      [],
    );
  });

  it("reports an effect's lost changes and rounds, and a journal page's lost text", () => {
    const rest = (key, was, is) => [{ rest: { [key]: was } }, { rest: { [key]: is } }];
    const effect = "!actors.effects!a.e";
    const changes = [{ key: "x", value: "1" }];
    assertOnly(unexpected(...rest(effect, { changes }, {})), /changes/);
    assert.deepEqual(unexpected(...rest(effect, { changes }, { system: { changes } })), []);
    assertOnly(unexpected(...rest(effect, { duration: { rounds: 5 } }, {})), /rounds: 5/);
    const page = (content) => ({ _id: "p", name: "P", text: { content } });
    assertOnly(unexpected(...rest("!journal.pages!j.p", page("Long"), page(""))), /text/);
  });
});

describe("readWorld", () => {
  it("never writes to the world, even through a link", async () => {
    const root = mkdtempSync(join(tmpdir(), "naruto-test-"));
    try {
      const real = join(root, "real");
      const db = new ClassicLevel(real, { valueEncoding: "json" });
      await db.put("!actors!a", { _id: "a", name: "Sample" });
      await db.close();
      mkdirSync(join(root, "world", "data"), { recursive: true });
      symlinkSync(real, join(root, "world", "data", "actors"));
      const before = readdirSync(real).sort();

      const docs = await readWorld(join(root, "world"));
      assert.equal(docs["!actors!a"].name, "Sample");
      assert.deepEqual(readdirSync(real).sort(), before);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
