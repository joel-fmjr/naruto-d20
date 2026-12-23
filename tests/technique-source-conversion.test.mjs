import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { convertTechniqueSource } from "../scripts/features/techniques/source-conversion.mjs";

const FIXTURES = ["simple", "prerequisite", "weapon-attack"];
const loadFixture = (name) =>
  JSON.parse(readFileSync(new URL(`./fixtures/v11/technique-${name}.json`, import.meta.url)));
const clone = (value) => JSON.parse(JSON.stringify(value));
const row = (_id, extra = {}) => ({ _id, name: _id, ...extra });

describe("convertTechniqueSource", () => {
  for (const name of FIXTURES) {
    it(`keeps the actions of a real v11 technique (${name})`, () => {
      const { system } = loadFixture(name);
      const before = clone(system);
      const after = convertTechniqueSource(system);
      assert.ok(before.actions.length);
      assert.deepEqual(
        after.actions,
        Object.fromEntries(before.actions.map((a, i) => [a._id, { ...a, sort: i * 100_000 }])),
      );
      assert.deepEqual(after.changes, {});
      assert.deepEqual(after.scriptCalls, {});
      assert.deepEqual(after.flags.boolean, []);
      assert.deepEqual(after._pending, { actions: true, changes: true, scripts: true });

      const { actions, changes, scriptCalls, flags, _pending, ...rest } = after;
      for (const key of ["actions", "changes", "scriptCalls", "flags"]) delete before[key];
      assert.deepEqual(rest, before);
    });
  }

  it("keys every list by row ID and keeps the order", () => {
    const after = convertTechniqueSource({
      actions: [row("bbbb"), row("aaaa"), row("cccc")],
      changes: [row("ch2", { target: "ac" }), row("ch1", { target: "fort" })],
      scriptCalls: [row("sc2"), row("sc1")],
    });
    assert.deepEqual(Object.keys(after.actions), ["bbbb", "aaaa", "cccc"]);
    assert.deepEqual(
      Object.values(after.actions).map((a) => a.sort),
      [0, 100_000, 200_000],
    );
    assert.deepEqual(after.changes, {
      ch2: row("ch2", { target: "ac" }),
      ch1: row("ch1", { target: "fort" }),
    });
    assert.deepEqual(Object.keys(after.scriptCalls), ["sc2", "sc1"]);
  });

  it("reads the old action `id`", () => {
    const { actions } = convertTechniqueSource({ actions: [{ id: "old1", name: "A" }] });
    assert.deepEqual(actions, { old1: { _id: "old1", name: "A", sort: 0 } });
  });

  it("gives rows with an invalid or repeated ID a new one", () => {
    const { actions } = convertTechniqueSource({
      actions: [row("same", { name: "first" }), row("same", { name: "second" }), row("a.b"), {}],
    });
    const entries = Object.entries(actions);
    assert.equal(entries.length, 4);
    assert.equal(actions.same.name, "first");
    for (const [id, action] of entries) {
      assert.match(id, /^[A-Za-z0-9]+$/);
      assert.equal(action._id, id);
    }
  });

  it("drops empty rows", () => {
    assert.deepEqual(convertTechniqueSource({ changes: [null, row("c1")] }).changes, {
      c1: row("c1"),
    });
  });

  it("keeps only the boolean flags that were on", () => {
    const { flags } = convertTechniqueSource({
      flags: { boolean: { on: true, off: false }, dictionary: { key: "value" } },
    });
    assert.deepEqual(flags, { boolean: ["on"], dictionary: { key: "value" } });
  });

  it("changes nothing the second time", () => {
    const once = convertTechniqueSource(loadFixture("simple").system);
    assert.deepEqual(convertTechniqueSource(clone(once)), once);
  });

  it("leaves v12 data and partial updates alone", () => {
    for (const source of [
      {
        actions: { a: { _id: "a", sort: 5 } },
        changes: { c: { _id: "c" } },
        scriptCalls: {},
        flags: { boolean: ["on"] },
      },
      { mastery: 3 },
      {},
    ]) {
      assert.deepEqual(convertTechniqueSource(clone(source)), source);
    }
  });

  it("keeps v11's threat range of 20 on attacks that stored none", () => {
    const { actions } = convertTechniqueSource({
      actions: [
        row("strike", { actionType: "mwak", ability: { critMult: 3 } }),
        row("nocrit", { actionType: "rwak", ability: { critRange: null } }),
        row("ward", { actionType: "save" }),
      ],
    });
    assert.deepEqual(actions.strike.ability, { critMult: 3, critRange: 20 });
    assert.deepEqual(actions.nocrit.ability, { critRange: null });
    assert.equal(actions.ward.ability, undefined);
  });
});
