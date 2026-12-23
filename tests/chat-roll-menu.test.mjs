import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import {
  registerNarutoRerollHandler,
  registerNarutoRollContextMenu,
} from "../scripts/features/chat/rerolls.mjs";

describe("the reroll options of a chat message", () => {
  const originals = {};
  let hooks, message, used;
  beforeEach(() => {
    for (const key of ["Actor", "Hooks", "game", "HTMLElement", "fromUuidSync"])
      originals[key] = globalThis[key];
    hooks = {};
    used = [];
    globalThis.HTMLElement = class {
      dataset = { messageId: "m1" };
      closest() {
        return this;
      }
    };
    globalThis.Hooks = { on: (name, fn) => (hooks[name] = fn) };
    globalThis.Actor = class {};
    const actor = Object.assign(new Actor(), {
      isOwner: true,
      flags: { "naruto-d20": { actionPoints: 1 } },
    });
    globalThis.fromUuidSync = () => actor;
    message = {
      isAuthor: true,
      flags: { "naruto-d20": { reroll: { actorUuid: "Actor.a", source: "menu-test" } } },
      getFlag: (scope, key) => message.flags[scope]?.[key],
      rolls: [{ dice: [{ faces: 20 }], total: 10 }],
    };
    globalThis.game = {
      i18n: { localize: (key) => key },
      user: { isGM: false },
      messages: new Map([["m1", message]]),
    };
    registerNarutoRerollHandler("menu-test", {
      canAlter: () => true,
      canAddActionPoint: () => true,
      addActionPoint: async () => used.push("action point"),
    });
    registerNarutoRollContextMenu();
  });
  afterEach(() => {
    for (const [key, value] of Object.entries(originals)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  });

  it("uses the entry format of Foundry 14", async () => {
    const entries = [];
    hooks.getChatMessageContextOptions({}, entries);
    assert.equal(entries.length, 4);
    for (const entry of entries) {
      assert.deepEqual(Object.keys(entry).sort(), ["icon", "label", "onClick", "visible"]);
    }
    const li = new HTMLElement();
    assert.ok(entries.every((entry) => entry.visible(li)));
    // Foundry calls it with the click and the message's element.
    await entries[0].onClick({}, li);
    assert.deepEqual(used, ["action point"]);
  });
});
