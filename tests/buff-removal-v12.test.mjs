import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import { answerDialogs } from "./support/fake-applications.mjs";

const { registerTurnMaintenance } =
  await import("../scripts/features/automation/maintenance/turn-maintenance.mjs");

const GLOBALS = ["foundry", "game", "ui", "Hooks", "window"];
const settle = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * PF1e 12.1 removes an ended buff's tracking effect without waiting for it. Deleting the
 * buff meanwhile removes the effect a second time, which the server refuses; and turning
 * the buff back on meanwhile updates an effect that is about to vanish.
 */
describe("ended buffs on PF1e 12", () => {
  const originals = {};
  let hooks, actor, problems;
  beforeEach(() => {
    for (const key of GLOBALS) originals[key] = globalThis[key];
    hooks = {};
    problems = [];
    globalThis.foundry = { ...originals.foundry, utils: { escapeHTML: String } };
    globalThis.game = {
      user: { id: "me" },
      i18n: { localize: (key) => key, format: (key) => key },
      combat: { round: 2 },
      time: { worldTime: 6000 },
    };
    globalThis.ui = { notifications: { warn() {}, info() {} } };
    globalThis.Hooks = { on: (name, fn) => (hooks[name] = fn) };
    globalThis.window = globalThis;
    globalThis.RollPF = { safeRoll: async (formula) => ({ total: Number(formula) }) };
    const items = new Map();
    items[Symbol.iterator] = () => items.values();
    actor = {
      uuid: "Actor.a",
      isOwner: true,
      activeOwner: { isSelf: true },
      items,
      flags: { "naruto-d20": { chakra: { pool: { value: 20 }, reserve: { value: 0 } } } },
      update: async () => {},
      deleteEmbeddedDocuments: async (_type, [id]) => {
        if (items.get(id).system.effect) throw new Error("ActiveEffect does not exist!");
        items.delete(id);
      },
    };
    registerTurnMaintenance();
  });
  afterEach(() => {
    for (const key of GLOBALS) {
      if (originals[key] === undefined) delete globalThis[key];
      else globalThis[key] = originals[key];
    }
  });

  function addBuff(flags) {
    const buff = {
      id: "b1",
      name: "Buff",
      type: "buff",
      actor,
      flags: { "naruto-d20": { sourceId: "Compendium.x", ...flags } },
      system: { active: true, effect: {} },
      update: async (changes) => {
        const active = changes["system.active"];
        if (active === undefined) return;
        if (active && buff.system.effect) problems.push("turned on over a vanishing effect");
        buff.system.active = active;
        if (active) buff.system.effect = {};
        else setTimeout(() => (buff.system.effect = undefined), 30);
      },
    };
    actor.items.set("b1", buff);
    return buff;
  }

  it("deletes an expired common buff once its effect is gone", async (t) => {
    t.mock.method(console, "error", (...args) => problems.push(args.join(" ")));
    const buff = addBuff();
    await buff.update({ "system.active": false });
    const changed = { system: { active: false } };
    hooks.updateItem(buff, changed, { pf1: { reason: "duration" } }, "me");
    await settle(150);
    assert.deepEqual(problems, []);
    assert.ok(!actor.items.has("b1"));
  });

  it("renews a maintained buff once its effect is gone", async () => {
    const maintenance = { enabled: true, resource: "chakra", cost: 1, policy: "forced" };
    actor.items.set("t1", { id: "t1", name: "Stance", system: { automation: { maintenance } } });
    const buff = addBuff({
      maintenanceBuff: { sourceTechniqueId: "t1", model: "toggle", startRound: 1, interval: 1 },
    });
    answerDialogs();
    hooks.updateCombat({ round: 2, combatant: { actor } }, { round: 2 });
    await settle(150);
    assert.deepEqual(problems, []);
    assert.equal(buff.system.active, true);
    assert.ok(buff.system.effect);
  });
});
