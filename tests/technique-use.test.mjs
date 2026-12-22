import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import {
  computeTechniqueDerived,
  createTechniqueDataModel,
} from "../scripts/features/techniques/model.mjs";
import { performTechnique } from "../scripts/features/techniques/use.mjs";
import { installFakePf1 } from "./support/fake-pf1-model.mjs";

const POOL = "flags.naruto-d20.chakra.pool.value";

/** Foundry's Collection: a Map that iterates over its values. */
class Collection extends Map {
  *[Symbol.iterator]() {
    yield* this.values();
  }
}

describe("using a technique", () => {
  const originals = {};
  let fake, warnings, cards, hooks, settings;
  beforeEach(() => {
    for (const key of ["ui", "Hooks", "ChatMessage"]) originals[key] = globalThis[key];
    fake = installFakePf1();
    warnings = [];
    cards = [];
    hooks = {};
    settings = { enforceLearning: false, automaticBuffs: false, skipRollDialogs: false };
    Object.assign(globalThis.game, {
      settings: { get: (_scope, key) => settings[key] },
      i18n: { localize: (key) => key, format: (key) => key },
    });
    globalThis.foundry.applications.handlebars.renderTemplate = async (_path, data) => data;
    globalThis.ui = { notifications: { warn: (message) => warnings.push(message), info() {} } };
    globalThis.Hooks = {
      on: (name, fn) => (hooks[name] = fn),
      off: (name) => delete hooks[name],
    };
    globalThis.ChatMessage = {
      getSpeaker: () => ({}),
      create: async (data) => cards.push(data),
    };
  });
  afterEach(() => {
    fake.restore();
    for (const [key, value] of Object.entries(originals)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  });

  /** An actor holding 20 chakra and one technique costing 5, perform DC 13. */
  function setup({
    system = {},
    roll,
    used = { shared: {} },
    action = {},
    withAction = true,
  } = {}) {
    const calls = { use: [], rolls: [], itemUse: 0 };
    const actor = {
      id: "actor1",
      name: "Ninja",
      isOwner: true,
      items: new Collection(),
      flags: { "naruto-d20": { chakra: { pool: { value: 20, temp: 0 }, reserve: { value: 0 } } } },
      system: { skills: { nin: { rank: 0 } } },
      updates: [],
      update: async (data) => actor.updates.push(data),
      rollSkill: async (key, options) => {
        calls.rolls.push([key, options]);
        return roll;
      },
    };
    const data = {
      rank: 4,
      complexity: "E-Class",
      discipline: "Ninjutsu",
      chakraCost: 5,
      automation: {},
      description: { value: "" },
      ...system,
    };
    data.derived ??= { ...computeTechniqueDerived(data), performDC: 13, skillThreshold: 4 };
    const item = {
      id: "tech1",
      name: "Katon",
      actor,
      system: data,
      actions: new Collection(),
      use: async () => calls.itemUse++,
    };
    const fakeAction = {
      id: "action1",
      ...action,
      use: async (options) => {
        calls.use.push(options);
        return typeof used === "function" ? used(fakeAction) : used;
      },
    };
    if (withAction) {
      item.actions.set("action1", fakeAction);
      item.defaultAction = fakeAction;
    }
    actor.items.set("tech1", item);
    return { actor, item, calls };
  }

  const rolled = (total) => ({
    roll: { total },
    message: { whisper: ["gm"], blind: true, rolls: [{ total }] },
  });
  const poolAfter = (actor) => actor.updates.find((update) => POOL in update)?.[POOL];

  it("spends the chakra when the perform check succeeds", async () => {
    const event = { shiftKey: false };
    const { actor, item, calls } = setup({ roll: rolled(13) });
    await performTechnique(item, "action1", event);
    assert.equal(calls.use.length, 1);
    assert.equal(calls.use[0].event, event);
    assert.ok(!("ev" in calls.use[0]) && !("actionId" in calls.use[0]));
    assert.equal(calls.itemUse, 0);
    assert.equal(poolAfter(actor), 15);
    assert.equal(cards.length, 1);
  });

  it("posts the outcome as privately as the roll", async () => {
    const { item } = setup({ roll: rolled(13) });
    await performTechnique(item, "action1");
    assert.deepEqual([cards[0].whisper, cards[0].blind], [["gm"], true]);
  });

  it("neither acts nor spends chakra when the perform check fails", async () => {
    const { actor, item, calls } = setup({ roll: rolled(12) });
    await performTechnique(item, "action1");
    assert.equal(calls.use.length, 0);
    assert.deepEqual(actor.updates, []);
    assert.equal(cards[0].content.cssClass, "failed");
  });

  it("treats a closed perform dialog as a cancellation, not a failure", async () => {
    for (const roll of [null, undefined]) {
      const { actor, item, calls } = setup({ roll });
      await performTechnique(item, "action1");
      assert.equal(calls.use.length, 0);
      assert.deepEqual(actor.updates, []);
      assert.deepEqual(cards, []);
    }
  });

  it("spends nothing when PF1e refuses or the player cancels the action", async () => {
    for (const used of [{ error: 3 }, undefined, null]) {
      const { actor, item, calls } = setup({ roll: rolled(20), used: () => used });
      await performTechnique(item, "action1");
      assert.equal(calls.use.length, 1);
      assert.deepEqual(actor.updates, []);
      assert.deepEqual(cards, []);
    }
  });

  it("skips the perform check once the skill ranks reach the threshold", async () => {
    const { actor, item, calls } = setup();
    actor.system.skills.nin.rank = 4;
    await performTechnique(item, "action1");
    assert.deepEqual(calls.rolls, []);
    assert.equal(poolAfter(actor), 15);
  });

  it("opens the perform dialog as the player's PF1e setting says, shift inverting it", async () => {
    const skipped = async (setting, event) => {
      settings.skipRollDialogs = setting;
      const { item, calls } = setup({ roll: null });
      await performTechnique(item, "action1", event);
      return calls.rolls[0][1].skipDialog;
    };
    assert.equal(await skipped(false, null), false);
    assert.equal(await skipped(true, null), true);
    assert.equal(await skipped(false, { shiftKey: true }), true);
    assert.equal(await skipped(true, { shiftKey: true }), false);
  });

  it("adjusts size once PF1e has the roll data, and cleans up after", async () => {
    const rollData = { size: 4 };
    let during;
    const { item, actor } = setup({
      roll: rolled(20),
      system: { attackAdjustments: { sizeBonus: 1 } },
      used: (action) => {
        const actionUse = { actor, item, action, shared: { action, rollData, damageBonus: [] } };
        hooks["pf1.action.init"](actionUse);
        during = rollData.size;
        return actionUse;
      },
    });
    await performTechnique(item, "action1");
    assert.equal(during, 5);
    assert.equal(rollData.size, 4);
    assert.deepEqual(hooks, {});
  });

  describe("through PF1e's own item use", () => {
    const useItem = (item, options) => {
      const Model = createTechniqueDataModel();
      const model = Object.assign(new Model(), { parent: item });
      return model.use(options);
    };

    it("performs the default action", async () => {
      const event = {};
      const { actor, item, calls } = setup({ roll: rolled(13) });
      await useItem(item, { event, token: "token" });
      assert.deepEqual([calls.use[0].event, calls.use[0].token], [event, "token"]);
      assert.equal(poolAfter(actor), 15);
    });

    it("performs the action an old macro or chat card asks for", async () => {
      const { item, calls } = setup({ roll: rolled(13) });
      const event = {};
      item.defaultAction = { id: "other" };
      await useItem(item, { actionId: "action1", ev: event });
      assert.equal(calls.use[0].event, event);
    });

    it("warns instead of guessing when the asked action is gone", async () => {
      const { actor, item } = setup({ roll: rolled(13) });
      await useItem(item, { actionId: "missing" });
      assert.deepEqual(warnings, ["NarutoD20.Notifications.ActionNotFound"]);
      assert.deepEqual(actor.updates, []);
    });

    it("warns for a technique without actions", async () => {
      const { actor, item } = setup({ withAction: false });
      await useItem(item);
      assert.deepEqual(warnings, ["NarutoD20.Notifications.NoActionsConfigured"]);
      assert.deepEqual(actor.updates, []);
    });
  });
});
