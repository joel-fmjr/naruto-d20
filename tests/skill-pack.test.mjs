import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { describe, it } from "node:test";

import {
  LEARN_KEYS,
  NARUTO_SKILLS,
  preselectSkillPreset,
  registerSkillPresets,
  resolveSkillAbility,
  skillLabel,
} from "../scripts/features/actor-stats/skills.mjs";

const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url)));
const DIR = new URL("../packs/_source/skills/", import.meta.url);
const loadSkills = () =>
  readdirSync(DIR).map((file) => JSON.parse(readFileSync(new URL(file, DIR))));

describe("skill compendium", () => {
  it("holds the five disciplines plus athletics", () => {
    const ids = loadSkills().map((s) => s.system.identifier);
    assert.deepEqual(ids.sort(), ["athletics", "ckc", "fui", "gnj", "nin", "tai"]);
  });

  it("matches NARUTO_SKILLS abilities and English names", () => {
    const names = read("lang/en.json").NarutoD20.Skills;
    const byId = new Map(loadSkills().map((s) => [s.system.identifier, s]));
    for (const [key, { ability }] of Object.entries(NARUTO_SKILLS)) {
      assert.equal(byId.get(key).system.ability, ability);
      assert.equal(byId.get(key).name, names[key]);
    }
  });

  it("copies PF1e's athletics rules", () => {
    const { system } = loadSkills().find((s) => s.system.identifier === "athletics");
    assert.equal(system.ability, "str");
    assert.equal(system.acp, true);
    assert.match(system.reference, /^Compendium\.pf1\.rules\./);
  });

  it("uses valid, unique document IDs", () => {
    const skills = loadSkills();
    assert.equal(new Set(skills.map((s) => s._id)).size, skills.length);
    for (const s of skills) {
      assert.match(s._id, /^[A-Za-z0-9]{16}$/);
      assert.equal(s._key, `!items!${s._id}`);
      assert.equal(s.type, "skill");
      assert.deepEqual(s.system.sets, ["adventure"]);
    }
  });

  it("is declared in the manifest and packed with the others", () => {
    const manifest = read("module.json");
    assert.ok(manifest.packs.some((p) => p.name === "skills" && p.path === "packs/skills"));
    assert.ok(manifest.packFolders[0].packs.includes("skills"));
    const { scripts } = read("package.json");
    assert.match(scripts["pack:all"], /pack:skills/);
    assert.match(scripts["unpack:all"], /unpack:skills/);
  });
});

describe("skill registration", () => {
  it("offers presets with and without background skills", () => {
    const config = { skillPresets: { core: {} } };
    registerSkillPresets(config);
    assert.ok(config.skillPresets.core);
    assert.deepEqual(config.skillPresets.naruto.packs, ["pf1.skills-core", "naruto-d20.skills"]);
    assert.deepEqual(config.skillPresets.narutoBackground, {
      label: "NarutoD20.SkillPresets.narutoBackground",
      packs: ["pf1.skills-core", "pf1.skills-background", "naruto-d20.skills"],
      background: true,
      sets: true,
    });
    for (const lang of ["en", "pt-BR"]) {
      const labels = read(`lang/${lang}.json`).NarutoD20.SkillPresets;
      assert.deepEqual(Object.keys(labels), ["naruto", "narutoBackground"]);
    }
  });

  it("preselects our skills in PF1e's first-launch setup, which would replace them", () => {
    const select = { value: "core" };
    const element = { querySelector: (q) => (q === '[name="optional.skills"]' ? select : null) };
    preselectSkillPreset(null, element);
    assert.equal(select.value, "naruto");
    assert.doesNotThrow(() => preselectSkillPreset(null, { querySelector: () => null }));
  });

  it("keeps five learn disciplines", () => {
    assert.deepEqual([...LEARN_KEYS].sort(), ["ckc", "fui", "gnj", "nin", "tai"]);
  });

  it("reads the ability from the skill item, else the discipline default", () => {
    assert.equal(
      resolveSkillAbility({ system: { skills: { nin: { ability: "wis" } } } }, "nin"),
      "wis",
    );
    assert.equal(resolveSkillAbility({ system: {} }, "nin"), "int");
  });

  it("labels disciplines without PF1e's removed skill list", () => {
    const original = globalThis.game;
    globalThis.game = { i18n: { localize: (key) => `T:${key}` } };
    try {
      assert.equal(skillLabel("nin"), "T:NarutoD20.Skills.nin");
    } finally {
      if (original === undefined) delete globalThis.game;
      else globalThis.game = original;
    }
  });
});
