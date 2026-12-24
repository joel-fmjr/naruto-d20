import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import { answerDialogs, escapeHTML } from "./support/fake-applications.mjs";

const { applyModeBuff, promptModeChoice } =
  await import("../scripts/features/automation/buffs/application.mjs");
const { registerTurnMaintenance } =
  await import("../scripts/features/automation/maintenance/turn-maintenance.mjs");
const { promptElements } =
  await import("../scripts/features/automation/maintenance/element-damage.mjs");
const { registerTechniqueListListeners } = await import("../scripts/features/techniques/list.mjs");
const { TapReservesDialog } = await import("../scripts/features/chakra/tap-reserves.mjs");
const { TechniqueSynckitApp } = await import("../scripts/features/techniques/sync-app.mjs");

const GLOBALS = ["foundry", "game", "ui", "Hooks", "ChatMessage", "RollPF", "window", "$"];
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

describe("the module's dialogs", () => {
  const originals = {};
  let hooks, deleted;
  beforeEach(() => {
    for (const key of GLOBALS) originals[key] = globalThis[key];
    hooks = {};
    deleted = [];
    globalThis.foundry = {
      ...originals.foundry,
      utils: { escapeHTML },
      applications: { ...originals.foundry.applications, instances: new Map() },
    };
    globalThis.game = {
      user: { id: "me", targets: new Set() },
      i18n: { localize: (key) => key, format: (key, data) => `${key} ${Object.values(data)}` },
      settings: { get: () => undefined },
      combat: null,
      time: { worldTime: 0 },
    };
    globalThis.ui = { notifications: { warn() {}, info() {} } };
    globalThis.Hooks = { on: (name, fn) => (hooks[name] = fn), off() {} };
    globalThis.window = globalThis;
  });
  afterEach(() => {
    for (const key of GLOBALS) {
      if (originals[key] === undefined) delete globalThis[key];
      else globalThis[key] = originals[key];
    }
  });

  function makeActor() {
    const items = new Map();
    items[Symbol.iterator] = () => items.values();
    items.find = (predicate) => [...items.values()].find(predicate);
    const actor = {
      id: "actor1",
      uuid: "Actor.actor1",
      name: "<b>Ninja",
      isOwner: true,
      activeOwner: { isSelf: true },
      items,
      flags: { "naruto-d20": { chakra: { pool: { value: 20, temp: 0 }, reserve: { value: 0 } } } },
      system: { attributes: { hp: { value: 30 } } },
      updates: [],
      update: async (data) => actor.updates.push(data),
      deleteEmbeddedDocuments: async (_type, ids) => {
        deleted.push(...ids);
        for (const id of ids) items.delete(id);
      },
    };
    return actor;
  }

  const addItem = (actor, data) => {
    const item = {
      actor,
      updates: [],
      update: async (changes) => {
        item.updates.push(changes);
        if ("system.active" in changes) item.system.active = changes["system.active"];
      },
      ...data,
    };
    actor.items.set(item.id, item);
    return item;
  };

  /** Run a combat turn on which a maintained technique's upkeep is due. */
  async function upkeep(maintenance, ...answers) {
    const actor = makeActor();
    const technique = addItem(actor, {
      id: "tech1",
      name: "<i>Stance",
      system: { automation: { maintenance: { enabled: true, ...maintenance } } },
    });
    const buff = addItem(actor, {
      id: "buff1",
      type: "buff",
      name: "Stance",
      system: { active: true },
      flags: {
        "naruto-d20": {
          maintenanceBuff: {
            sourceTechniqueId: technique.id,
            model: "toggle",
            startRound: 1,
            interval: 1,
          },
        },
      },
    });
    const dialogs = answerDialogs(...answers);
    registerTurnMaintenance();
    hooks.updateCombat({ round: 2, combatant: { actor } }, { round: 2 });
    await settle();
    return { actor, buff, dialogs };
  }

  const renewed = (buff) => buff.updates.some((update) => update["system.active"] === true);

  describe("chakra upkeep", () => {
    const chakra = { resource: "chakra", cost: 2, policy: "prompt" };
    beforeEach(() => {
      globalThis.RollPF = { safeRoll: async (formula) => ({ total: Number(formula) }) };
    });

    it("ends the stance and spends nothing when closed or deactivated", async () => {
      for (const answer of [{ press: "deactivate" }, null]) {
        deleted = [];
        const { actor, buff } = await upkeep(chakra, answer);
        assert.deepEqual(actor.updates, []);
        assert.deepEqual(deleted, ["buff1"]);
        assert.ok(!renewed(buff));
      }
    });

    it("pays and keeps the stance when maintained, the default", async () => {
      const { actor, buff, dialogs } = await upkeep(chakra, { press: "maintain" });
      assert.equal(actor.updates[0]["flags.naruto-d20.chakra.pool.value"], 18);
      assert.ok(renewed(buff));
      assert.equal(dialogs[0].buttons.find((button) => button.default).action, "maintain");
      assert.ok(!dialogs[0].content.includes("<b>"));
      assert.ok(!dialogs[0].content.includes("<i>"));
    });
  });

  describe("HP upkeep", () => {
    const hp = { resource: "hp", cost: "1d4", policy: "prompt" };
    let rolls;
    beforeEach(() => {
      rolls = 0;
      globalThis.RollPF = {
        safeRoll: async () => (rolls++, { total: 3, toMessage: async () => {} }),
      };
      globalThis.ChatMessage = { implementation: { getSpeaker: () => ({}) } };
    });

    it("ends the stance and costs no HP when closed or broken", async () => {
      for (const answer of [{ press: "break" }, null]) {
        deleted = [];
        const { actor, dialogs } = await upkeep(hp, answer);
        assert.deepEqual(actor.updates, []);
        assert.equal(rolls, 0);
        assert.deepEqual(deleted, ["buff1"]);
        assert.ok(!dialogs[0].content.includes("<i>"));
      }
    });

    it("costs the HP when paid", async (t) => {
      // Paying renews the stance's buff, and there is no compendium here to take it from.
      t.mock.method(console, "warn", () => {});
      globalThis.game.packs = { get: () => undefined };
      const { actor, dialogs } = await upkeep(hp, { press: "pay" });
      assert.deepEqual(actor.updates[0], { "system.attributes.hp.value": 27 });
      assert.equal(dialogs[0].buttons.find((button) => button.default).action, "pay");
    });
  });

  describe("maintenance mode", () => {
    const item = { id: "tech1", name: "<i>Champuru" };

    it("answers as before for every way out", async () => {
      const ask = async (options, answer) => {
        answerDialogs(answer);
        return promptModeChoice(item, options);
      };
      assert.equal(await ask({ initial: true }, null), null);
      assert.equal(await ask({ allowBreak: true }, null), "break");
      assert.equal(await ask({ allowBreak: true }, { press: "break" }), "break");
      assert.equal(await ask({ initial: true }, { press: "str" }), "str");
    });

    it("focuses the current mode and escapes the name", async () => {
      const dialogs = answerDialogs(null);
      await promptModeChoice(item, { current: "str" });
      assert.equal(dialogs[0].buttons.find((button) => button.default).action, "str");
      assert.ok(!dialogs[0].content.includes("<i>"));
    });

    /** Close the first choice of a technique the actor owns, and record every write. */
    async function closeFirstChoice({ activeBuff = false } = {}) {
      const actor = makeActor();
      actor.createEmbeddedDocuments = async () => assert.fail("created an item");
      const owned = [addItem(actor, { ...item, system: {} })];
      if (activeBuff) {
        owned.push(
          addItem(actor, {
            id: "buff1",
            type: "buff",
            system: { active: true },
            flags: { "naruto-d20": { maintenanceBuff: { sourceTechniqueId: item.id } } },
          }),
        );
      }
      answerDialogs(null);
      await applyModeBuff(item, actor);
      return {
        deleted,
        updates: [actor, ...owned].flatMap((document) => document.updates),
        items: [...actor.items.keys()],
      };
    }

    it("changes nothing when the first choice is closed", async () => {
      assert.deepEqual(await closeFirstChoice(), { deleted: [], updates: [], items: ["tech1"] });
    });

    it("keeps an active mode buff when the first choice is closed", async () => {
      assert.deepEqual(await closeFirstChoice({ activeBuff: true }), {
        deleted: [],
        updates: [],
        items: ["tech1", "buff1"],
      });
    });
  });

  describe("damage elements", () => {
    it("answers null when cancelled or closed, the elements when confirmed", async () => {
      for (const answer of [{ press: "cancel" }, null]) {
        answerDialogs(answer);
        assert.equal(await promptElements({ name: "Stance" }, 2), null);
      }
      answerDialogs({ press: "confirm", fields: { "maintenance-element-1": "wind" } });
      assert.deepEqual(await promptElements({ name: "Stance" }, 2), ["cold", "wind"]);
    });
  });

  describe("removing a technique", () => {
    /** Wire the real list listeners on a stub part and click the delete button. */
    async function remove(answer) {
      const clicks = {};
      const element = (selector) => {
        const stub = new Proxy(
          {},
          {
            get: (_target, key) =>
              key === "on"
                ? (_event, handler) => ((clicks[selector] = handler), stub)
                : key === "val"
                  ? () => ""
                  : () => stub,
          },
        );
        return stub;
      };
      globalThis.$ = () => ({ find: element });
      const actor = makeActor();
      let removed = 0;
      addItem(actor, { id: "tech1", name: "<i>Katon", delete: async () => removed++ });
      registerTechniqueListListeners();
      actor.type = "character";
      hooks.renderActorSheetPF(
        { actor, parts: { chakra: {} } },
        null,
        { editable: false },
        { parts: ["chakra"] },
      );
      const dialogs = answerDialogs(answer);
      await clicks[".shinobi-technique-delete"]({
        preventDefault() {},
        currentTarget: { closest: () => ({ dataset: { itemId: "tech1" } }) },
      });
      return { removed, dialogs };
    }

    it("keeps it unless confirmed, with Yes focused as before", async () => {
      assert.equal((await remove(null)).removed, 0);
      assert.equal((await remove({ press: "no" })).removed, 0);
      const { removed, dialogs } = await remove({ press: "yes" });
      assert.equal(removed, 1);
      assert.equal(dialogs[0].buttons.find((button) => button.default).action, "yes");
      assert.ok(!dialogs[0].content.includes("<i>"));
    });
  });

  describe("Tap Reserves window", () => {
    function open({ isOwner = true } = {}) {
      const actor = makeActor();
      actor.isOwner = isOwner;
      actor.flags["naruto-d20"].chakra.reserve.value = 10;
      let rolls = 0;
      actor.rollSkill = async () => (rolls++, undefined);
      const app = new TapReservesDialog(actor);
      app._readValues = () => ({ amount: 3, seal: "none", swift: false, sitBonus: "" });
      return { app, rolls: () => rolls };
    }

    it("rolls once however fast it is clicked", async () => {
      const { app, rolls } = open();
      await Promise.all([app._onRoll(), app._onRoll()]);
      assert.equal(rolls(), 1);
      await app._onRoll();
      assert.equal(rolls(), 2);
    });

    /** A rendered window's elements, as far as `_onRender` uses them. */
    function render(app) {
      const listeners = {};
      let focused = 0;
      const amount = { addEventListener() {}, focus: () => focused++ };
      app.element = {
        querySelector: (selector) => (selector === ".tap-amount" ? amount : {}),
        querySelectorAll: () => [],
        addEventListener: (name, fn) => (listeners[name] = fn),
      };
      app._updateDC = () => {};
      return { listeners, focused: () => focused };
    }

    it("focuses the amount on every render, reopening included", async () => {
      const { app } = open();
      const window = render(app);
      await app._onRender({}, {});
      await app._onRender({}, {});
      assert.equal(window.focused(), 2);
    });

    it("closes on Escape from inside its fields, and on nothing else", () => {
      const { app, rolls } = open();
      const window = render(app);
      app._attachFrameListeners();
      let stopped = 0;
      const press = (key) =>
        window.listeners.keydown({ key, preventDefault() {}, stopPropagation: () => stopped++ });
      press("a");
      assert.ok(!app.closed);
      press("Escape");
      assert.ok(app.closed);
      assert.equal(stopped, 1);
      assert.equal(rolls(), 0);
    });

    it("does not roll for someone who cannot update the actor", async () => {
      const { app, rolls } = open({ isOwner: false });
      await app._onRoll();
      assert.equal(rolls(), 0);
    });
  });

  describe("Synckit window", () => {
    function open({ isOwner = true } = {}) {
      const actor = makeActor();
      actor.isOwner = isOwner;
      let syncs = 0;
      globalThis.game.packs = { get: () => (syncs++, undefined) };
      const app = new TechniqueSynckitApp({ actor });
      app.actor = actor;
      app.element = { querySelectorAll: () => [{ dataset: { itemId: "tech1" } }] };
      const click = () =>
        TechniqueSynckitApp.DEFAULT_OPTIONS.actions.sync.call(app, {}, { disabled: false });
      return { click, syncs: () => syncs };
    }

    it("syncs once however fast it is clicked", async () => {
      const { click, syncs } = open();
      await Promise.all([click(), click()]);
      assert.equal(syncs(), 1);
    });

    it("syncs nothing for someone who cannot update the actor", async () => {
      const { click, syncs } = open({ isOwner: false });
      await click();
      assert.equal(syncs(), 0);
    });
  });
});
