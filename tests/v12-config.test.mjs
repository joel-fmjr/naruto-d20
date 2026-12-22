import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { BUFF_TARGETS } from "../scripts/core/flag-paths.mjs";
import {
  registerBonusTypes,
  registerBuffTargets,
  registerScriptCallCategories,
  registerWeaponConfig,
  sortBuffTargets,
} from "../scripts/core/pf1-config.mjs";

const makeConfig = () => ({
  buffTargetCategories: {},
  buffTargets: {},
  weaponGroups: {},
  weaponProficiencies: {},
  weaponTypes: {},
});

describe("PF1e v12 config registration", () => {
  it("requires Foundry 14.371 and PF1e 12.1", () => {
    const manifest = JSON.parse(readFileSync(new URL("../module.json", import.meta.url)));
    assert.equal(manifest.compatibility.minimum, "14.371");
    assert.equal(manifest.compatibility.verified, "14");
    const pf1 = manifest.relationships.systems.find((s) => s.id === "pf1");
    assert.equal(pf1.compatibility.minimum, "12.1");
  });

  it("registers every buff target with its raw translation key", () => {
    const config = makeConfig();
    registerBuffTargets(config);
    assert.deepEqual(Object.keys(config.buffTargets).sort(), Object.keys(BUFF_TARGETS).sort());
    assert.equal(config.buffTargets.chakraPool.label, "NarutoD20.BuffTargets.ChakraPool");
    assert.equal(config.buffTargets.chakraPool.category, "chakra");
    assert.equal(config.buffTargetCategories.technique.label, "NarutoD20.BuffTargets.Category");
  });

  it("sorts targets by localized label inside each category", () => {
    const config = makeConfig();
    registerBuffTargets(config);
    const labels = {
      "NarutoD20.BuffTargets.ChakraReserve": "AAA",
      "NarutoD20.BuffTargets.ChakraPool": "ZZZ",
    };
    sortBuffTargets(config, (key) => labels[key] ?? "MMM", "en");
    const { chakraReserve, chakraPool, tapReserves, learnCkc } = config.buffTargets;
    assert.ok(chakraReserve.sort < tapReserves.sort);
    assert.ok(tapReserves.sort < chakraPool.sort);
    assert.equal(chakraReserve.sort, 90000);
    assert.ok(learnCkc.sort >= 91000);
  });

  it("accepts every bonus type our feats use", () => {
    const config = { bonusTypes: { untyped: "PF1.ModifierType.untyped" } };
    registerBonusTypes(config);
    assert.equal(config.bonusTypes.untyped, "PF1.ModifierType.untyped");
    for (const lang of ["en", "pt-BR"]) {
      const { NarutoD20 } = JSON.parse(
        readFileSync(new URL(`../lang/${lang}.json`, import.meta.url)),
      );
      for (const type of ["feat", "synergy", "aptitude"]) {
        assert.equal(config.bonusTypes[type], `NarutoD20.BonusTypes.${type}`);
        assert.ok(NarutoD20.BonusTypes[type]);
      }
    }
  });

  it("registers weapon config in the v12 shape", () => {
    const config = makeConfig();
    registerWeaponConfig(config);
    assert.equal(typeof config.weaponGroups.ninWeapons, "string");
    for (const key of ["ninWeapons", "archaicWeapons", "exoticWeapons"]) {
      assert.equal(config.weaponProficiencies[key], `NarutoD20.WeaponProficiency.${key}`);
      assert.deepEqual(config.weaponTypes[key], {
        _label: `NarutoD20.WeaponType.${key}`,
        light: "PF1.WeaponSubtypes.light",
        "1h": "PF1.WeaponSubtypes.1h",
        "2h": "PF1.WeaponSubtypes.2h",
        ranged: "PF1.WeaponSubtypes.ranged",
      });
    }
  });

  it("adds techniques to the use and postUse script categories", () => {
    const use = { itemTypes: new Set(["feat"]) };
    const postUse = { itemTypes: new Set() };
    registerScriptCallCategories(new Map(Object.entries({ use, postUse })));
    assert.ok(use.itemTypes.has("naruto-d20.technique"));
    assert.ok(use.itemTypes.has("feat"));
    assert.ok(postUse.itemTypes.has("naruto-d20.technique"));
  });
});
