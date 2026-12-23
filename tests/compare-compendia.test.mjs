import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { compareCompendia } from "../tools/compare-compendia.mjs";

const UUID = "Compendium.naruto-d20.techniques.Item.abcdefghijklmnop";

function v11Doc({ system = {}, ...rest } = {}) {
  return {
    _id: "aaaaaaaaaaaaaaaa",
    _key: "!items!aaaaaaaaaaaaaaaa",
    name: "Sample",
    type: "buff",
    folder: "ffffffffffffffff",
    img: "icons/sample.webp",
    flags: { "naruto-d20": { source: "Book" } },
    _stats: { systemVersion: "11.11" },
    system: {
      description: { value: `<p>See @UUID[${UUID}]{it}.</p>`, instructions: "" },
      changes: [
        { _id: "ch1", formula: "4", target: "skill.ath", type: "enh", operator: "add" },
        { _id: "ch2", formula: "2", target: "ac", type: "untyped", operator: "add" },
      ],
      contextNotes: [{ text: "Note", target: "skill.per" }],
      actions: [],
      ...system,
    },
    ...rest,
  };
}

/** What a correct conversion of `v11Doc()` looks like: new row IDs, new skill IDs. */
function v12Doc({ system = {}, ...rest } = {}) {
  return v11Doc({
    _stats: { systemVersion: "12.1" },
    system: {
      description: { value: `<p>See @UUID[${UUID}]{it}.</p>` },
      changes: {
        new1: { _id: "new1", formula: "4", target: "skill.athletics", type: "enh" },
        new2: { _id: "new2", formula: "2", target: "ac" },
      },
      contextNotes: { n1: { text: "Note", target: "skill.perception" } },
      actions: undefined,
      ...system,
    },
    ...rest,
  });
}

const diff = (after, before = v11Doc()) => compareCompendia([before], [after]);
const assertReported = (after, pattern, before) => {
  const found = diff(after, before);
  assert.equal(found.length, 1, found.join("\n"));
  assert.match(found[0], pattern);
};

const technique = (actions, extra = {}) => ({
  ...(Array.isArray(actions) ? v11Doc() : v12Doc()),
  type: "naruto-d20.technique",
  system: { description: {}, actions, ...extra },
});
const action = (_id, formula = "1d8") => ({
  _id,
  name: "Use",
  actionType: "rwak",
  ability: { critRange: 20 },
  damage: { parts: [{ formula, types: ["fire"] }] },
});

describe("compareCompendia", () => {
  it("accepts lists that became records and renamed targets", () => {
    assert.deepEqual(diff(v12Doc()), []);
  });

  it("reports a missing document", () => {
    const found = compareCompendia([v11Doc()], []);
    assert.equal(found.length, 1);
    assert.match(found[0], /Sample.*missing/);
  });

  it("reports a document that was not there before", () => {
    const found = compareCompendia([], [v12Doc()]);
    assert.equal(found.length, 1);
    assert.match(found[0], /Sample.*new/);
  });

  it("reports changed identity fields", () => {
    assertReported(v12Doc({ _key: "!items!other" }), /_key/);
    assertReported(v12Doc({ name: "Other" }), /name/);
    assertReported(v12Doc({ folder: null }), /folder/);
    assertReported(v12Doc({ img: "other.webp" }), /img/);
    assertReported(v12Doc({ type: "feat" }), /type/);
    assertReported(v12Doc({ flags: { "naruto-d20": {} } }), /flags/);
  });

  it("reports a changed description but not a dropped empty one", () => {
    const value = `<p>Look at @UUID[${UUID}]{it}.</p>`;
    assertReported(v12Doc({ system: { description: { value } } }), /description\.value/);
  });

  it("accepts how Foundry cleans up HTML, but not other text changes", () => {
    const text = (value) => ({ system: { description: { value } } });
    const before = v11Doc(text("<p>The clan&#x27;s &amp; kin&#39;s</p>\n\n"));
    assert.deepEqual(diff(v12Doc(text("<p>The clan's &amp; kin's</p>")), before), []);
    assertReported(v12Doc(text("<p>The clans &amp; kin's</p>")), /description/, before);
  });

  it("accepts defaults and labels that v12 no longer stores", () => {
    const old = {
      changes: [{ _id: "c", formula: "1", target: "ac", type: "untyped", flavor: "SHORT NAME" }],
      contextNotes: [],
      scriptCalls: [{ _id: "s", name: "Run", type: "script", category: "use", value: "x()" }],
      actions: [{ _id: "a", name: "Use", actionType: "other" }],
    };
    const now = {
      changes: { n: { _id: "n", formula: "1", target: "ac", type: "untyped" } },
      contextNotes: undefined,
      scriptCalls: { m: { _id: "m", name: "Run", category: "use", value: "x()" } },
      actions: { b: { _id: "b", name: "Use" } },
    };
    assert.deepEqual(diff(v12Doc({ system: now }), v11Doc({ system: old })), []);
  });

  it("reports a lost critical multiplier, but not unwritten defaults", () => {
    const attack = (ability) => ({ _id: "a", name: "Attack", actionType: "mwak", ability });
    const old = (ability) => v11Doc({ system: { actions: [attack(ability)] } });
    const now = (ability) => v12Doc({ system: { actions: { a: attack(ability) } } });
    assertReported(now({}), /actions/, old({ critMult: 3 }));
    assert.deepEqual(diff(now({ critRange: 20, critMult: 3 }), old({ critMult: 3 })), []);
    assert.deepEqual(diff(now({ critRange: 20 }), old({})), []);
  });

  it("reports an attack that no longer threatens, because v12 reads a missing range as none", () => {
    const attack = (ability) => ({ _id: "a", name: "Attack", actionType: "mwak", ability });
    const old = (ability) => v11Doc({ system: { actions: [attack(ability)] } });
    const now = (ability) => v12Doc({ system: { actions: { a: attack(ability) } } });
    assertReported(now({}), /actions/, old({ critRange: 20, critMult: 2 }));
    assertReported(now({}), /actions/, old({}));
    assert.deepEqual(diff(now({}), old({ critRange: null })), []);
  });

  it("reports a weapon that lost v11's implicit simple category", () => {
    const weapon = (doc, system) => ({ ...doc({ system }), type: "weapon" });
    const before = weapon(v11Doc, {});
    assertReported(weapon(v12Doc, { subType: "misc" }), /weapon category/, before);
    assert.deepEqual(diff(weapon(v12Doc, { subType: "simple" }), before), []);
  });

  it("reports any change to data that was already in v12's format", () => {
    const system = { rank: 3, automation: { enabled: true }, hd: 8 };
    const before = v12Doc({ system });
    assert.deepEqual(diff(v12Doc({ system }), before), []);
    assertReported(v12Doc({ system: { ...system, rank: 4 } }), /system\.rank/, before);
    assertReported(v12Doc({ system: { ...system, hd: undefined } }), /system\.hd/, before);
    assertReported(
      v12Doc({ system: { ...system, automation: { enabled: false } } }),
      /system\.automation/,
      before,
    );
  });

  it("reports energy resistance text that was split up", () => {
    const text = "Fire: min(level, 2 × HD); by hand";
    const before = v11Doc({ system: { traits: { eres: { value: [], custom: text } } } });
    const now = (...eres) => v12Doc({ system: { traits: { eres } } });
    assert.deepEqual(diff(now({ formula: "0", types: [text] }), before), []);
    assertReported(
      now(
        { formula: "2", types: ["Fire: min(level, × HD)"] },
        { formula: "0", types: ["by hand"] },
      ),
      /energy resistance/,
      before,
    );
  });

  it("reports a UUID that points elsewhere, wherever it is", () => {
    const links = (id) => ({
      links: { supplements: [{ uuid: `Compendium.naruto-d20.feats.${id}` }] },
    });
    const before = v11Doc({ system: links("Item.bbbbbbbbbbbbbbbb") });
    assertReported(v12Doc({ system: links("Item.cccccccccccccccc") }), /UUID/, before);
  });

  it("treats the UUID form without the document type as the same", () => {
    const links = (id) => ({
      links: { supplements: [{ uuid: `Compendium.naruto-d20.feats.${id}` }] },
    });
    const before = v11Doc({ system: links("bbbbbbbbbbbbbbbb") });
    assert.deepEqual(diff(v12Doc({ system: links("Item.bbbbbbbbbbbbbbbb") }), before), []);
  });

  it("reports a lost, reordered or altered row", () => {
    const { new1, new2 } = v12Doc().system.changes;
    assertReported(v12Doc({ system: { changes: { new1 } } }), /changes/);
    assertReported(v12Doc({ system: { changes: { new2, new1 } } }), /changes/);
    assertReported(
      v12Doc({ system: { changes: { new1: { ...new1, formula: "" }, new2 } } }),
      /changes/,
    );
    assertReported(
      v12Doc({ system: { changes: { new1: { ...new1, target: "skill.ath" }, new2 } } }),
      /changes/,
    );
    assertReported(v12Doc({ system: { contextNotes: {} } }), /contextNotes/);
  });

  it("reports a lost script call", () => {
    const before = v11Doc({ system: { scriptCalls: [{ _id: "s", name: "Run", value: "x()" }] } });
    assertReported(v12Doc(), /scriptCalls/, before);
  });

  it("maps class skills to their new IDs", () => {
    const before = v11Doc({
      system: { classSkills: { kpl: true, ath: true, nin: true, acr: false } },
    });
    const good = v12Doc({ system: { classSkills: ["nin", "knowledge.planes", "athletics"] } });
    assert.deepEqual(diff(good, before), []);
    assertReported(
      v12Doc({ system: { classSkills: ["nin", "athletics"] } }),
      /classSkills/,
      before,
    );
  });

  it("reports class skills that are still in the old form", () => {
    const before = v11Doc({ system: { classSkills: { acr: true } } });
    assertReported(v12Doc({ system: { classSkills: { acr: true } } }), /classSkills/, before);
  });

  it("requires a technique to keep its action IDs, in order", () => {
    const before = technique([action("one"), action("two")]);
    const good = technique({ one: action("one"), two: action("two") });
    assert.deepEqual(diff(good, before), []);
    assertReported(technique({ xxx: action("xxx"), two: action("two") }), /action IDs/, before);
    assertReported(technique({ two: action("two"), one: action("one") }), /action IDs/, before);
  });

  it("allows new action IDs on other types, but not other damage", () => {
    const before = v11Doc({ type: "attack", system: { actions: [action("one")] } });
    const after = (a) => v12Doc({ type: "attack", system: { actions: { [a._id]: a } } });
    assert.deepEqual(diff(after(action("new")), before), []);
    assertReported(after(action("new", "")), /actions/, before);
  });

  it("orders actions by `sort` when they have one", () => {
    const before = technique([action("one"), action("two")]);
    const after = technique({
      two: { ...action("two"), sort: 100_000 },
      one: { ...action("one"), sort: 0 },
    });
    assert.deepEqual(diff(after, before), []);
  });

  describe("actors", () => {
    /** Without its own skills and speeds, it is an actor PF1e has converted. */
    const actor = (items, system) => ({
      ...(system ? v11Doc() : v12Doc()),
      _key: "!actors!aaaaaaaaaaaaaaaa",
      type: "npc",
      system: system ?? {},
      items,
    });

    it("compares the items inside them", () => {
      assert.deepEqual(diff(actor([v12Doc()]), actor([v11Doc()])), []);
      assertReported(actor([]), /missing/, actor([v11Doc()]));
      const lost = v12Doc({ system: { contextNotes: {} } });
      assertReported(actor([lost]), /contextNotes/, actor([v11Doc()]));
    });

    it("expects the speeds and skills PF1e moved into items", () => {
      const before = actor([], {
        attributes: { speed: { land: { base: 15 }, fly: { base: 0 } } },
        skills: { acr: { rank: 3 }, per: { rank: 0 } },
      });
      const skill = (identifier, rank) => ({
        _id: `skill-${identifier}`,
        name: identifier,
        type: "skill",
        system: { identifier, rank },
      });
      const speed = (formula) => ({
        _id: "speed",
        name: "Race (Movement)",
        type: "feat",
        system: { changes: { a: { target: "landSpeed", operator: "set", formula } } },
      });
      assert.deepEqual(diff(actor([skill("acrobatics", 3), speed("15")]), before), []);
      assertReported(actor([skill("acrobatics", 3)]), /speed\.land/, before);
      assertReported(actor([speed("15"), skill("acrobatics", 0)]), /skill.*acr/, before);
      const extra = { _id: "x", name: "Stray", type: "feat", system: {} };
      assertReported(actor([skill("acrobatics", 3), speed("15"), extra]), /Stray.*new/, before);
    });
  });
});
