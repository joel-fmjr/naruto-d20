import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";

import { validateCompendia } from "../tools/validate-compendia.mjs";

const PACKS = [
  "skills",
  "techniques",
  "feats",
  "technique-buffs",
  "equipments",
  "occupations",
  "occupations-community",
  "classes",
  "symbiote-swarms",
];
const roots = [];
after(() => roots.forEach((root) => rmSync(root, { recursive: true, force: true })));

/** Errors for a source tree holding only these documents. */
function errorsFor(pack, ...docs) {
  const root = mkdtempSync(join(tmpdir(), "naruto-compendia-"));
  roots.push(root);
  for (const name of PACKS) mkdirSync(join(root, "packs/_source", name), { recursive: true });
  docs.forEach((doc, i) =>
    writeFileSync(join(root, "packs/_source", pack, `${i}.json`), JSON.stringify(doc)),
  );
  return validateCompendia({ root })
    .issues.filter((issue) => issue.severity === "error")
    .map((issue) => issue.message);
}

const item = (type, system = {}, rest = {}) => ({
  _id: `${type}0001`,
  _key: `!items!${type}0001`,
  name: `Test ${type}`,
  type,
  system,
  ...rest,
});
const feat = (system) => item("feat", { subType: "feat", ...system });
const change = (fields) => ({
  changes: { ch1: { _id: "ch1", formula: "1", target: "ac", ...fields } },
});

function assertRejected(errors, pattern) {
  assert.equal(errors.length, 1, errors.join("\n"));
  assert.match(errors[0], pattern);
}

describe("validateCompendia on PF1e v12 data", () => {
  it("accepts records", () => {
    const system = {
      ...change({ target: "skill.knowledge.planes", formula: "@skills.athletics.rank" }),
      contextNotes: { n1: { text: "Note", target: "skill.nin" } },
      scriptCalls: { s1: { name: "Run", value: "" } },
      actions: { a1: { _id: "a1", name: "Use" } },
    };
    assert.deepEqual(errorsFor("feats", feat(system)), []);
  });

  for (const field of ["actions", "changes", "contextNotes", "scriptCalls"]) {
    it(`rejects ${field} stored as a list`, () => {
      assertRejected(
        errorsFor("feats", feat({ [field]: [] })),
        new RegExp(`${field} must be a record`),
      );
    });
  }

  it("rejects unsaved conversions", () => {
    assertRejected(errorsFor("feats", feat({ _pending: { changes: true } })), /_pending/);
  });

  it("rejects a row stored under another ID", () => {
    const system = { actions: { a1: { _id: "other", name: "Use" } } };
    assertRejected(errorsFor("feats", feat(system)), /a1.*other/);
  });

  it("rejects an action ID that PF1e cannot look up", () => {
    assertRejected(
      errorsFor("feats", feat({ actions: { "a-1": { _id: "a-1" } } })),
      /invalid.*a-1/,
    );
  });

  it("rejects v11 skill IDs", () => {
    assertRejected(errorsFor("feats", feat(change({ target: "skill.per" }))), /skill\.per/);
    assertRejected(errorsFor("feats", feat(change({ target: "skill.crf.alchemy" }))), /skill\.crf/);
    assertRejected(
      errorsFor("feats", feat(change({ formula: "@skills.ath.rank" }))),
      /skills\.ath/,
    );
    assertRejected(
      errorsFor("feats", feat({ contextNotes: { n: { text: "", target: "skill.kpl" } } })),
      /skill\.kpl/,
    );
    assertRejected(errorsFor("feats", feat({ classSkills: ["nin", "ste"] })), /classSkills.*ste/);
    assertRejected(errorsFor("feats", feat({ classSkills: { ste: true } })), /classSkills must be/);
  });

  it("rejects save targets that do nothing", () => {
    assertRejected(errorsFor("feats", feat(change({ target: "sav.fort" }))), /sav\.fort/);
  });

  it("requires link IDs on techniques only, as PF1e's own links have none", () => {
    const links = {
      supplements: [{ uuid: "Compendium.pf1.feats.Item.WKIVfdosc5SqYzmP", level: 1 }],
    };
    assert.deepEqual(errorsFor("feats", feat({ links })), []);
    const errors = errorsFor("techniques", item("naruto-d20.technique", { links }));
    assert.ok(errors.some((message) => /supplements\[0\] missing _id/.test(message)));
  });

  it("requires a category on weapons, as PF1e's default leaves everyone non-proficient", () => {
    const weapon = (system) => errorsFor("equipments", item("weapon", system));
    assertRejected(weapon({}), /subType/);
    assertRejected(weapon({ subType: "misc" }), /subType/);
    assert.deepEqual(weapon({ subType: "simple" }), []);
  });

  it("requires weapon properties that PF1e knows", () => {
    const weapon = (properties) =>
      errorsFor("equipments", item("weapon", { subType: "simple", properties }));
    assertRejected(weapon(["trip"]), /properties/);
    assertRejected(weapon({ trp: true }), /properties/);
    assert.deepEqual(weapon(["trp", "fin"]), []);
  });

  it("requires class weapon proficiencies that PF1e or the module registers", () => {
    const cls = (weaponProf) => errorsFor("classes", item("class", { tag: "example", weaponProf }));
    assertRejected(cls(["simple", "Nin Weapon"]), /weaponProf/);
    assert.deepEqual(cls(["simple", "ninWeapons"]), []);
  });

  it("requires every class to have its own tag", () => {
    const cls = (id, tag) => ({ ...item("class", { tag }), _id: id, _key: `!items!${id}` });
    assert.deepEqual(errorsFor("classes", cls("c1", "genin"), cls("c2", "chuunin")), []);
    assertRejected(errorsFor("classes", cls("c1", "")), /system\.tag/);
    assertRejected(errorsFor("classes", cls("c1", "genin"), cls("c2", "genin")), /genin.*also/);
  });

  it("checks actors and the items inside them", () => {
    const actor = (...items) => ({
      _id: "swarm1",
      _key: "!actors!swarm1",
      name: "Swarm",
      type: "npc",
      system: {},
      items,
    });
    const embedded = (doc) => ({ ...doc, _key: `!actors.items!swarm1.${doc._id}` });
    assert.deepEqual(errorsFor("symbiote-swarms", actor(embedded(feat({})))), []);
    assertRejected(
      errorsFor("symbiote-swarms", actor(embedded(feat({ changes: [] })))),
      /Test feat.*changes must be a record/,
    );
    assertRejected(errorsFor("symbiote-swarms", actor(embedded(item("class")))), /system\.tag/);
    assertRejected(
      errorsFor("symbiote-swarms", { ...actor(), system: { _pending: { skills: {} } } }),
      /_pending/,
    );
  });

  it("passes the real source", () => {
    const { issues } = validateCompendia();
    assert.deepEqual(
      issues.filter((issue) => issue.severity === "error"),
      [],
    );
  });

  it("requires a threat range on attacks, which PF1e 12 otherwise never lets crit", () => {
    const attack = (ability, actionType = "mwak") => ({
      actions: { a1: { _id: "a1", name: "Attack", actionType, ability } },
    });
    const weapon = (system) => item("weapon", { subType: "simple", ...system });
    assertRejected(errorsFor("equipments", weapon(attack({ damage: "str" }))), /critRange/);
    assertRejected(errorsFor("equipments", weapon(attack(undefined, "twak"))), /critRange/);
    assert.deepEqual(errorsFor("equipments", weapon(attack({ critRange: 20 }))), []);
    assert.deepEqual(errorsFor("equipments", weapon(attack({ critRange: null }))), []);
    assert.deepEqual(errorsFor("equipments", weapon(attack(undefined, "save"))), []);
  });
});
