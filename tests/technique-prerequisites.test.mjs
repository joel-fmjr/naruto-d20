import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findMissingPrerequisites } from "../scripts/features/techniques/learn.mjs";

const source = { uuid: "Compendium.test.Item.base", name: "Base", type: "naruto-d20.technique" };
const link = { uuid: source.uuid, name: source.name, minimumMastery: 2 };
const resolve = async () => source;
const owned = (learned, mastery) => ({
  name: "Base",
  type: "naruto-d20.technique",
  _stats: { compendiumSource: source.uuid },
  system: { discipline: "Ninjutsu", learning: { learned }, mastery },
});
const target = (links = [link]) => ({ system: { links: { prerequisites: links }, learning: {} } });

describe("technique prerequisites", () => {
  it("requires an actor's learned technique at the minimum mastery", async () => {
    for (const items of [[], [owned(false, 5)], [owned(true, 1)]]) {
      assert.equal((await findMissingPrerequisites(target(), { items }, { resolve })).length, 1);
    }
    assert.deepEqual(
      await findMissingPrerequisites(target(), { items: [owned(true, 2)] }, { resolve }),
      [],
    );
  });
  it("accepts legacy copies without provenance, but not different known sources", async () => {
    const legacy = owned(true, 3);
    delete legacy._stats;
    assert.deepEqual(
      await findMissingPrerequisites(target(), { items: [legacy] }, { resolve }),
      [],
    );
    legacy._stats = { compendiumSource: "Compendium.other.Item.base" };
    assert.equal(
      (await findMissingPrerequisites(target(), { items: [legacy] }, { resolve })).length,
      1,
    );
  });
  it("handles feats, broken links, and a per-actor GM override", async () => {
    const feat = { uuid: "Item.feat", name: "Feat", type: "feat" };
    const featLink = { uuid: feat.uuid, name: feat.name };
    const featResolve = async () => feat;
    assert.deepEqual(
      await findMissingPrerequisites(
        target([featLink]),
        { items: [feat] },
        { resolve: featResolve },
      ),
      [],
    );
    assert.equal(
      (await findMissingPrerequisites(target([link]), { items: [] }, { resolve: async () => null }))
        .length,
      1,
    );
    const item = target();
    item.actor = {};
    item.system.learning.ignorePrerequisites = true;
    assert.deepEqual(await findMissingPrerequisites(item, { items: [] }, { resolve }), []);
    delete item.actor;
    assert.equal((await findMissingPrerequisites(item, { items: [] }, { resolve })).length, 1);
  });
  it("recognizes an equivalent feat from a different compendium", async () => {
    const feat = { uuid: "Compendium.naruto-d20.feats.Item.x", name: "Dodge", type: "feat" };
    const actor = {
      items: [
        {
          type: "feat",
          name: "DODGE",
          _stats: { compendiumSource: "Compendium.pf1.feats.Item.y" },
        },
      ],
    };
    assert.deepEqual(
      await findMissingPrerequisites(target([{ uuid: feat.uuid }]), actor, {
        resolve: async () => feat,
      }),
      [],
    );
  });

  it("requires the learned rank technique for Iaiken without requiring an active buff", async () => {
    const readTechnique = (filename) =>
      JSON.parse(readFileSync(new URL(`../packs/_source/techniques/${filename}`, import.meta.url)));
    const iaiken = readTechnique(
      "KENSOKU__IAIKEN__SWIFT_FISTS__UNDODGEABLE_FIST__v0wUbdZtIDsUBXdA.json",
    );
    const rank = readTechnique("SHODAN_KOUSOKU__RANK_ONE_SPEED__TRCgxJOvq2Kk8cDI.json");
    const uuid = `Compendium.naruto-d20.techniques.Item.${rank._id}`;
    assert.equal(iaiken.system.links.prerequisites[0]?.uuid, uuid);
    const resolveRank = async (value) => (value === uuid ? { ...rank, uuid } : null);
    const actorRank = {
      ...rank,
      _stats: { compendiumSource: uuid },
      system: { ...rank.system, learning: { learned: false } },
    };
    assert.equal(
      (await findMissingPrerequisites(iaiken, { items: [actorRank] }, { resolve: resolveRank }))
        .length,
      1,
    );
    actorRank.system.learning.learned = true;
    assert.deepEqual(
      await findMissingPrerequisites(iaiken, { items: [actorRank] }, { resolve: resolveRank }),
      [],
    );
  });
});
