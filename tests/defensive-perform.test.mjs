import test from "node:test";
import assert from "node:assert/strict";
import {
  hasDefensivePerformCheck,
  rollDefensivePerformCheck,
} from "../scripts/features/techniques/defensive-perform.mjs";

const technique = (description, discipline = "Ninjutsu") => ({
  name: "Kawarimi",
  system: { description: { value: description }, discipline, derived: { masteryPerform: 2 } },
});

test("recognizes defensive uses, including markup and spelling variants", () => {
  for (const description of [
    "Avoiding an Attack",
    "Avoiding Attacks",
    "Defensive Maneuver",
    "Defensive Manuever",
    "<b>Avoiding</b> an Attack",
  ]) {
    assert.equal(hasDefensivePerformCheck(technique(description)), true, description);
  }
  assert.equal(hasDefensivePerformCheck(technique("A normal attack")), false);
});

test("rolls the discipline skill with mastery and removes the temporary hook", async () => {
  let hook;
  globalThis.Hooks = {
    on: (name, callback) => {
      assert.equal(name, "pf1.roll.skill.configure");
      hook = callback;
    },
    off: (_name, callback) => {
      assert.equal(callback, hook);
      hook = null;
    },
  };
  globalThis.game = {
    settings: { get: () => false },
    i18n: { localize: () => "Mastery", format: (_key, { name }) => `Defensive Perform: ${name}` },
  };
  const actor = {
    rollSkill: async (key, options) => {
      assert.equal(key, "nin");
      const rollOptions = { ...options, parts: [] };
      hook(actor, key, rollOptions);
      assert.deepEqual(rollOptions.parts, ["2[Mastery]"]);
      assert.equal(rollOptions.flavor, "Defensive Perform: Kawarimi");
      return null;
    },
  };
  await rollDefensivePerformCheck(actor, technique("Avoiding an Attack"));
  assert.equal(hook, null);
});
