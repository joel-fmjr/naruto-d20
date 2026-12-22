import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import { convertModulePacks } from "../scripts/dev/convert-packs.mjs";

const clone = (value) => JSON.parse(JSON.stringify(value));
const GLOBALS = ["game", "pf1", "foundry", "Item", "_replace"];

class Replacement {
  constructor(value) {
    this.value = value;
  }
}

function setProperty(object, path, value) {
  const keys = path.split(".");
  const last = keys.pop();
  keys.reduce((node, key) => (node[key] ??= {}), object)[last] = value;
}

/** An item that, like PF1e's, refuses partial updates while a conversion is unsaved. */
function makeItem(id, type, system = {}) {
  return {
    id,
    documentName: "Item",
    name: id,
    type,
    system: clone(system),
    writes: 0,
    toObject() {
      return clone({ _id: id, name: this.name, type, system: this.system });
    },
    apply({ _id, system, ...fields }) {
      assert.equal(_id, id);
      this.writes++;
      if (system instanceof Replacement) this.system = clone(system.value);
      else assert.ok(!this.system._pending, `${id}: partial update while pending`);
      for (const [path, value] of Object.entries(fields)) setProperty(this, path, value);
    },
  };
}

const applyAll = (items, updates) =>
  updates.forEach((update) => items.find((item) => item.id === update._id).apply(update));

function makeActor(id, items) {
  return {
    id,
    documentName: "Actor",
    name: id,
    type: "npc",
    flags: {},
    system: {},
    items,
    async updateEmbeddedDocuments(_type, updates) {
      applyAll(
        items,
        updates.map(({ system, ...rest }) =>
          system && !(system instanceof Replacement)
            ? {
                ...rest,
                ...Object.fromEntries(Object.entries(system).map(([k, v]) => [`system.${k}`, v])),
              }
            : { ...rest, ...(system && { system }) },
        ),
      );
    },
    async createEmbeddedDocuments(_type, data) {
      for (const d of data) items.push(makeItem(d.name, d.type, d.system));
    },
    async deleteEmbeddedDocuments(_type, ids) {
      for (const itemId of ids)
        items.splice(
          items.findIndex((item) => item.id === itemId),
          1,
        );
    },
  };
}

function makePack(name, documents, { type = "Item", packageName = "naruto-d20", ...rest } = {}) {
  return {
    collection: `${packageName}.${name}`,
    metadata: { id: `${packageName}.${name}`, packageName, type },
    index: { size: documents.length },
    documents,
    locked: true,
    lockLog: [],
    async configure({ locked }) {
      this.locked = locked;
      this.lockLog.push(locked);
    },
    async getDocuments() {
      return [...documents];
    },
    ...rest,
  };
}

describe("convertModulePacks", () => {
  const originals = {};
  let packs, migrated, errors;

  beforeEach(() => {
    for (const key of GLOBALS) originals[key] = globalThis[key];
    originals.error = console.error;
    originals.table = console.table;
    errors = [];
    console.error = (...args) => errors.push(args.join(" "));
    console.table = () => {};

    packs = [makePack("skills", [])];
    migrated = [];
    globalThis._replace = (value) => new Replacement(value);
    globalThis.foundry = { utils: { setProperty } };
    globalThis.game = {
      items: { fromCompendium: (doc) => doc.toObject() },
      packs: {
        get: (id) => packs.find((pack) => pack.collection === id),
        filter: (test) => packs.filter(test),
      },
    };
    globalThis.Item = {
      implementation: {
        async updateDocuments(updates, { pack }) {
          const target = packs.find((p) => p.collection === pack);
          assert.equal(target.locked, false, "Foundry refuses updates in a locked pack");
          applyAll(target.documents, updates);
        },
      },
    };
    globalThis.pf1 = {
      utils: { createTag: (name) => `tag:${name}` },
      migrations: {
        pack: {
          // PF1e saves its own types and skips the ones that modules add.
          async migrate(pack, options) {
            migrated.push({ pack: pack.collection, options });
            if (pack.fail) throw new Error("database closed");
            for (const doc of pack.documents) {
              for (const item of doc.items ?? [doc]) {
                if (!item.type.includes(".") && !item.stuck) delete item.system._pending;
              }
            }
          },
        },
      },
    };
  });
  afterEach(() => {
    console.error = originals.error;
    console.table = originals.table;
    for (const key of GLOBALS) {
      if (originals[key] === undefined) delete globalThis[key];
      else globalThis[key] = originals[key];
    }
  });

  it("has PF1e convert its own types with the old skill IDs", async () => {
    packs.push(makePack("feats", [makeItem("a", "feat", { _pending: { changes: true } })]));
    const results = await convertModulePacks();
    assert.deepEqual(results.at(-1), { pack: "naruto-d20.feats", count: 1, pending: 0 });
    const { options } = migrated.find(({ pack }) => pack === "naruto-d20.feats");
    assert.equal(options.legacy, true);
    assert.equal(options.unlock, true);
  });

  it("leaves other packages and other document types alone", async () => {
    packs.push(makePack("feats", [], { packageName: "pf1" }));
    packs.push(makePack("journal", [], { type: "JournalEntry" }));
    const results = await convertModulePacks();
    assert.deepEqual(
      results.map(({ pack }) => pack),
      ["naruto-d20.skills"],
    );
  });

  it("saves techniques with their action IDs", async () => {
    const technique = makeItem("t", "naruto-d20.technique", {
      actions: { keepMe: { _id: "keepMe" } },
      _pending: { actions: true },
    });
    packs.push(makePack("techniques", [technique]));
    const results = await convertModulePacks();
    assert.equal(results.at(-1).pending, 0);
    assert.deepEqual(technique.system, { actions: { keepMe: { _id: "keepMe" } } });
  });

  it("gives a class without a tag the one PF1e derives from its name", async () => {
    const plain = makeItem("Genin", "class", { tag: "" });
    const tagged = makeItem("Hive Mother Vermin", "class", { tag: "hiveMother" });
    packs.push(makePack("classes", [plain, tagged]));
    await convertModulePacks();
    assert.equal(plain.system.tag, "tag:Genin");
    assert.equal(tagged.system.tag, "hiveMother");
    assert.equal(tagged.writes, 0);
  });

  it("points broken save targets and old Athletics at the real ones", async () => {
    const item = makeItem("x", "buff", {
      changes: {
        a: { target: "sav.will", formula: "1" },
        b: { target: "skill.ath", formula: "@skills.ath.rank" },
        c: { target: "ac", formula: "2" },
      },
    });
    packs.push(makePack("technique-buffs", [item]));
    await convertModulePacks();
    assert.deepEqual(item.system.changes, {
      a: { target: "will", formula: "1" },
      b: { target: "skill.athletics", formula: "@skills.athletics.rank" },
      c: { target: "ac", formula: "2" },
    });
  });

  it("fixes the items and skills inside actors", async () => {
    const native = makeItem("Ninjutsu", "skill", { identifier: "nin", ability: "int" });
    const athletics = makeItem("Athletics", "skill", { identifier: "athletics", ability: "str" });
    packs[0] = makePack("skills", [native, athletics]);
    const items = [
      makeItem("c", "class", {}),
      makeItem("nin", "skill", { identifier: "nin", custom: true, rank: 2 }),
      makeItem("ath", "skill", { identifier: "ath", custom: true, rank: 3 }),
    ];
    packs.push(makePack("symbiote-swarms", [makeActor("Swarm", items)], { type: "Actor" }));
    await convertModulePacks();
    assert.equal(items[0].system.tag, "tag:c");
    assert.equal(items.length, 3);
    assert.deepEqual(
      [items[1].name, items[1].system.custom, items[1].system.rank],
      ["Ninjutsu", false, 2],
    );
    assert.deepEqual([items[2].system.identifier, items[2].system.rank], ["athletics", 3]);
  });

  it("changes nothing the second time", async () => {
    const technique = makeItem("t", "naruto-d20.technique", {
      actions: {},
      _pending: { actions: true },
    });
    const cls = makeItem("Genin", "class", {
      classSkills: ["ath"],
      changes: { a: { target: "sav.fort", formula: "1" } },
    });
    const embedded = makeItem("Chuunin", "class", {});
    packs.push(makePack("techniques", [technique]), makePack("classes", [cls]));
    packs.push(makePack("symbiote-swarms", [makeActor("Swarm", [embedded])], { type: "Actor" }));
    await convertModulePacks();
    const writes = [technique, cls, embedded].map((item) => item.writes);
    assert.ok(writes.every((n) => n > 0));
    await convertModulePacks();
    assert.deepEqual(
      [technique, cls, embedded].map((item) => item.writes),
      writes,
    );
  });

  it("counts documents and embedded items that are still pending", async () => {
    const stuck = Object.assign(makeItem("s", "feat", { _pending: { changes: true } }), {
      stuck: true,
    });
    packs.push(makePack("symbiote-swarms", [makeActor("Swarm", [stuck])], { type: "Actor" }));
    const results = await convertModulePacks();
    assert.equal(results.at(-1).pending, 1);
  });

  it("reports a failing pack, locks it again and goes on", async () => {
    const bad = makePack("feats", [], { fail: true });
    const good = makePack("classes", [makeItem("Genin", "class", {})]);
    packs.push(bad, good);
    const results = await convertModulePacks();
    assert.match(results.find(({ pack }) => pack === bad.collection).error, /database closed/);
    assert.match(errors.join("\n"), /naruto-d20\.feats/);
    assert.deepEqual(bad.lockLog, [false, true]);
    assert.deepEqual(good.lockLog, [false, true]);
    assert.equal(good.documents[0].system.tag, "tag:Genin");
  });
});
