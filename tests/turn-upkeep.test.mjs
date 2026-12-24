import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

const MODULE = "naruto-d20";
const setPath = (object, path, value) => {
  const keys = path.split(".");
  const last = keys.pop();
  keys.reduce((node, key) => (node[key] ??= {}), object)[last] = value;
};
const applyChanges = (target, changes) => {
  for (const [path, value] of Object.entries(changes)) {
    if (path !== "_id") setPath(target, path, structuredClone(value));
  }
};

const hooks = {};
const dialogs = [];
const messages = [];
let answer; // button to press in each dialog, or null to close it
let targets;

globalThis.window = globalThis;
globalThis.CONFIG = { time: { roundTime: 6 } };
globalThis.Hooks = { on: (name, handler) => (hooks[name] = handler) };
globalThis.foundry = {
  utils: {
    deepClone: structuredClone,
    escapeHTML: (text) => text,
    isEmpty: (o) => !Object.keys(o).length,
  },
  applications: {
    api: {
      DialogV2: {
        async wait({ buttons }) {
          dialogs.push(buttons.map((button) => button.action));
          await new Promise((resolve) => setTimeout(resolve, 0));
          const press = typeof answer === "function" ? answer() : answer;
          return press
            ? buttons.find((button) => button.action === press).callback(null, {})
            : null;
        },
      },
    },
  },
};
globalThis.ui = {
  notifications: { warn: (text) => messages.push(text), info: (text) => messages.push(text) },
};
globalThis.ChatMessage = { implementation: { getSpeaker: () => ({}), create: async () => {} } };
const evaluate = (formula, data = {}) =>
  Function(
    "floor",
    `return ${String(formula).replace(/@(\w+)/g, (_, key) => data[key] ?? 0)}`,
  )(Math.floor);
globalThis.RollPF = {
  safeRoll: async (formula, data) => ({
    total: evaluate(formula, data),
    toMessage: async () => {},
  }),
  safeRollSync: (formula, data) => ({ total: evaluate(formula, data) }),
};
const BUFFS = ["TEST", "TEST (Dexterity)", "TEST (Strength)", "OTHER", "JOURYOKU (STRENGTH RANK)"];
globalThis.game = {
  user: { id: "user" },
  time: { worldTime: 0 },
  i18n: { localize: (key) => key, format: (key) => key },
  settings: {
    get: (_module, key) =>
      ({ buffTargetFiltering: "respectTechnique", customBuffCompendia: "" })[key] ?? false,
  },
  packs: {
    get: () => ({
      getIndex: async () => BUFFS.map((name) => ({ _id: name, name })),
      getDocument: async (name) => ({
        uuid: name,
        toObject: () => ({ name, type: "buff", system: { changes: {} } }),
      }),
    }),
  },
};

const { applyTechniqueBuff } = await import("../scripts/features/automation/buffs/application.mjs");
const { registerTurnMaintenance } =
  await import("../scripts/features/automation/maintenance/turn-maintenance.mjs");
registerTurnMaintenance();

const settle = () => new Promise((resolve) => setTimeout(resolve, 25));

function makeTechnique(maintenance, { id = "tech", name = "TEST", ...system } = {}) {
  return {
    id,
    name,
    type: `${MODULE}.technique`,
    system: {
      range: "Personal",
      mastery: 0,
      automation: {
        enabled: true,
        maintenance: { enabled: true, interval: 1, policy: "forced", ...maintenance },
      },
      ...system,
    },
  };
}

function makeActor(techniques, { pool = 20, hp = 50 } = {}) {
  const items = new Map(techniques.map((item) => [item.id, item]));
  let created = 0;
  const latency = () => new Promise((resolve) => setTimeout(resolve, 1)); // the server's answer
  const actor = {
    id: "actor",
    uuid: "actor",
    name: "Actor",
    type: "character",
    isOwner: true,
    activeOwner: { isSelf: true },
    items,
    effects: [],
    conditions: {},
    system: { attributes: { hp: { value: hp, max: 50 } }, traits: {} },
    flags: {
      [MODULE]: {
        chakra: { pool: { temp: 0, value: pool, max: 20 }, reserve: { value: 9, max: 9 } },
      },
    },
    getRollData: () => ({}),
    async update(changes) {
      await latency();
      applyChanges(actor, changes);
    },
    async setConditions(changes) {
      Object.assign(actor.conditions, changes);
      return {};
    },
    async updateEmbeddedDocuments(_type, updates) {
      for (const update of updates) applyChanges(items.get(update._id), update);
    },
    async deleteEmbeddedDocuments(_type, ids) {
      for (const id of ids) items.delete(id);
    },
    async createEmbeddedDocuments(_type, data) {
      return data.map((source) => {
        const item = { ...structuredClone(source), id: `buff${++created}`, actor };
        delete item.system.duration?.start; // not in PF1e 12's schema
        item.update = async (changes) => applyChanges(item, changes);
        items.set(item.id, item);
        return item;
      });
    },
  };
  items.find = (test) => [...items.values()].find(test);
  items.filter = (test) => [...items.values()].filter(test);
  items[Symbol.iterator] = () => items.values();
  return actor;
}

const buffs = (actor) => actor.items.filter((item) => item.type === "buff");
const state = (actor) => ({
  pool: actor.flags[MODULE].chakra.pool.value,
  hp: actor.system.attributes.hp.value,
  active: buffs(actor).filter((buff) => buff.system.active).length,
});
const ROUNDS = (value) => ({ duration: { units: "round", value } });
const NO_LIMIT = { duration: { units: "inst" } };

async function use(actor, technique, action = NO_LIMIT) {
  await applyTechniqueBuff(technique, actor, action);
}
async function startTurn(actor, round, id = "combat") {
  game.combat = { id, round, combatant: { actor } };
  hooks.updateCombat(game.combat, { round });
  await settle();
}

beforeEach(() => {
  dialogs.length = messages.length = 0;
  answer = null;
  targets = [];
  game.user.targets = targets;
  game.combat = { id: "combat", round: 1 };
  game.time.worldTime = 6000;
});

for (const [kind, action] of [
  ["with a duration", ROUNDS("5")],
  ["without a duration", NO_LIMIT],
]) {
  describe(`upkeep of a buff ${kind}`, () => {
    const start = async (maintenance, options, actorOptions) => {
      const technique = makeTechnique(maintenance, options);
      const actor = makeActor([technique], actorOptions);
      await use(actor, technique, action);
      return actor;
    };

    for (const [resource, expected] of [
      ["chakra", { pool: 17, hp: 50, active: 1 }],
      ["hp", { pool: 20, hp: 47, active: 1 }],
      ["chakraDamage", { pool: 17, hp: 50, active: 1 }],
    ]) {
      it(`charges ${resource} once per own turn`, async () => {
        const actor = await start({ resource, cost: "3" });
        assert.deepEqual(state(actor), { pool: 20, hp: 50, active: 1 });
        await startTurn(actor, 2);
        await startTurn(actor, 2);
        assert.deepEqual(state(actor), expected);
        assert.deepEqual(dialogs, []);
      });

      it(`rounds a fraction of ${resource} down`, async () => {
        const actor = await start({ resource, cost: "7 / 2" });
        await startTurn(actor, 2);
        assert.deepEqual(state(actor), expected);
      });

      it(`asks before charging ${resource}, and ends the buff on "no"`, async () => {
        const actor = await start({ resource, cost: "3", policy: "prompt" });
        await startTurn(actor, 2);
        assert.equal(dialogs.length, 1);
        assert.deepEqual(state(actor), { pool: 20, hp: 50, active: 0 });
        assert.equal(buffs(actor).length, 0);
      });

      it(`waives ${resource} from the chosen mastery step on`, async () => {
        const waived = { resource, cost: "3", policy: "prompt", waiver: "step", waiverStep: 2 };
        const actor = await start(waived, { mastery: 2 });
        await startTurn(actor, 2);
        assert.deepEqual(dialogs, []);
        assert.deepEqual(state(actor), { pool: 20, hp: 50, active: 1 });
      });
    }

    it("charges after a yes", async () => {
      const actor = await start({ resource: "chakra", cost: "3", policy: "prompt" });
      answer = "maintain";
      await startTurn(actor, 2);
      assert.deepEqual(state(actor), { pool: 17, hp: 50, active: 1 });
    });

    it("does not charge when the buff is removed while the question is open", async () => {
      const actor = await start({ resource: "chakra", cost: "3", policy: "prompt" });
      answer = () => {
        actor.items.delete(buffs(actor)[0].id);
        return "maintain";
      };
      await startTurn(actor, 2);
      assert.equal(state(actor).pool, 20);
    });

    it("rolls a chakra cost written as a formula", async () => {
      const cost = "4 - floor(@mastery / 5)";
      const actor = await start({ resource: "chakra", cost }, { mastery: 5 });
      await startTurn(actor, 2);
      assert.equal(state(actor).pool, 17);
    });

    it("ends the buff when the chakra is not enough", async () => {
      const actor = await start({ resource: "chakra", cost: "3" }, {}, { pool: 2 });
      await startTurn(actor, 2);
      assert.deepEqual(state(actor), { pool: 2, hp: 50, active: 0 });
      assert.equal(messages.length, 1);
    });

    it("ends the buff instead of dropping below 1 HP", async () => {
      const actor = await start({ resource: "hp", cost: "3" }, {}, { hp: 3 });
      await startTurn(actor, 2);
      assert.deepEqual(state(actor), { pool: 20, hp: 3, active: 0 });
    });

    it("leaves only gates fatigued when they end", async () => {
      const cost = { resource: "hp", cost: "3" };
      const other = await start(cost, {}, { hp: 3 });
      const gate = await start(cost, { discipline: "Hachimon Tonkou" }, { hp: 3 });
      game.combat.round = 1;
      await startTurn(other, 2);
      await startTurn(gate, 2);
      assert.deepEqual([other.conditions.fatigued, gate.conditions.fatigued], [undefined, true]);
    });

    it("heals each turn without needing a cost", async () => {
      const actor = await start({ resource: "", heal: "2" }, {}, { hp: 40 });
      await startTurn(actor, 2);
      assert.deepEqual(state(actor), { pool: 20, hp: 42, active: 1 });
    });

    it("charges every N rounds", async () => {
      const actor = await start({ resource: "chakra", cost: "3", interval: 2 });
      const seen = [];
      for (const round of [2, 3, 4, 5]) {
        await startTurn(actor, round);
        seen.push(state(actor).pool);
      }
      assert.deepEqual(seen, [20, 17, 17, 14]);
    });

    it("charges and then asks the mode", async () => {
      answer = "dex";
      const actor = await start({ resource: "chakra", cost: "3", choice: "mode" });
      answer = "str";
      await startTurn(actor, 2);
      assert.deepEqual(state(actor), { pool: 17, hp: 50, active: 1 });
      assert.deepEqual(
        buffs(actor).map((buff) => buff.name),
        ["TEST (Strength)"],
      );
    });

    it("asks about two buffs together, and charges both", async () => {
      const cost = { resource: "chakra", cost: "3", policy: "prompt" };
      const first = makeTechnique(cost);
      const second = makeTechnique(cost, { id: "two", name: "OTHER" });
      const actor = makeActor([first, second]);
      await use(actor, first, action);
      await use(actor, second, action);
      const open = [];
      answer = () => {
        open.push(dialogs.length);
        return "maintain";
      };
      await startTurn(actor, 2);
      assert.deepEqual(open, [2, 2]);
      assert.deepEqual(state(actor), { pool: 14, hp: 50, active: 2 });
    });

    it("charges two buffs on the same turn in full", async () => {
      const first = makeTechnique({ resource: "hp", cost: "3" });
      const second = makeTechnique({ resource: "hp", cost: "4" }, { id: "two", name: "OTHER" });
      const actor = makeActor([first, second]);
      await use(actor, first, action);
      await use(actor, second, action);
      await startTurn(actor, 2);
      assert.deepEqual(state(actor), { pool: 20, hp: 43, active: 2 });
    });
  });
}

describe("upkeep and the length of the buff", () => {
  const paid = { resource: "chakra", cost: "1" };

  it("keeps a duration in minutes as rounds", async () => {
    const technique = makeTechnique(paid);
    const actor = makeActor([technique]);
    await use(actor, technique, { duration: { units: "minute", value: "2" } });
    const { units, value } = buffs(actor)[0].system.duration;
    assert.deepEqual([units, value], ["round", "20"]);
  });

  it("pays for the round that asked, even when answered a round later", async () => {
    const technique = makeTechnique({ ...paid, policy: "prompt" });
    const actor = makeActor([technique]);
    await use(actor, technique, ROUNDS("5"));
    answer = () => {
      game.combat.round = 3;
      return "maintain";
    };
    await startTurn(actor, 2);
    answer = "maintain";
    await startTurn(actor, 3);
    assert.equal(state(actor).pool, 18);
  });

  it("does not charge on the turn it ends", async () => {
    const technique = makeTechnique(paid);
    const actor = makeActor([technique]);
    await use(actor, technique, ROUNDS("2"));
    await startTurn(actor, 2);
    await startTurn(actor, 3);
    assert.equal(state(actor).pool, 19);
  });

  it("does not restart the duration when the mode is chosen again", async () => {
    const technique = makeTechnique({ ...paid, choice: "mode" });
    const actor = makeActor([technique]);
    answer = "dex";
    await use(actor, technique, ROUNDS("5"));
    await startTurn(actor, 2);
    await startTurn(actor, 3);
    assert.equal(buffs(actor)[0].system.duration.value, "3");
    assert.equal(state(actor).pool, 18);
  });
});

describe("upkeep of a buff that outlives its combat", () => {
  const paid = { resource: "chakra", cost: "3" };
  /** Use the technique on round 6 and pay on round 7 of one combat. */
  const carryOver = async (maintenance, action) => {
    const technique = makeTechnique(maintenance);
    const actor = makeActor([technique]);
    await startTurn(actor, 6);
    await use(actor, technique, action);
    game.time.worldTime = 6006;
    await startTurn(actor, 7);
    return actor;
  };
  const poolsOf = async (actor, rounds, id) => {
    const seen = [];
    for (const round of rounds) {
      await startTurn(actor, round, id);
      seen.push(state(actor).pool);
    }
    return seen;
  };

  it("counts from the owner's first turn of the next combat without a duration", async () => {
    const actor = await carryOver(paid, NO_LIMIT);
    assert.equal(state(actor).pool, 17);
    assert.deepEqual(await poolsOf(actor, [1, 2, 3], "next"), [17, 14, 11]);
  });

  it("counts the interval from there too", async () => {
    const actor = await carryOver({ ...paid, interval: 2 }, NO_LIMIT);
    assert.deepEqual(await poolsOf(actor, [2, 3, 4, 5, 6], "next"), [20, 20, 17, 17, 14]);
  });

  it("restarts even when the next combat is already at a later round", async () => {
    const actor = await carryOver(paid, NO_LIMIT);
    assert.deepEqual(await poolsOf(actor, [9, 10], "next"), [17, 14]);
  });

  it("keeps charging every turn with a duration", async () => {
    const actor = await carryOver(paid, ROUNDS("5"));
    assert.deepEqual(await poolsOf(actor, [1, 2], "next"), [14, 11]);
  });

  it("charges with a duration on the round number it last paid in", async () => {
    const actor = await carryOver(paid, ROUNDS("9"));
    assert.deepEqual(await poolsOf(actor, [7, 8], "next"), [14, 11]);
  });

  it("gives the next mode only the time that is left", async () => {
    answer = "dex";
    const actor = await carryOver({ ...paid, choice: "mode" }, ROUNDS("5"));
    assert.equal(buffs(actor)[0].system.duration.value, "4");
    game.time.worldTime = 6012;
    await startTurn(actor, 1, "next");
    assert.equal(buffs(actor)[0].system.duration.value, "3");
  });

  it("starts at the next combat when the technique was used outside of one", async () => {
    const technique = makeTechnique(paid);
    const actor = makeActor([technique]);
    game.combat = null;
    await use(actor, technique);
    assert.deepEqual(await poolsOf(actor, [3, 4], "next"), [20, 17]);
  });
});

describe("using a technique with upkeep", () => {
  it("keeps the technique when the first mode question is closed", async () => {
    const technique = makeTechnique({ choice: "mode" });
    const actor = makeActor([technique]);
    await use(actor, technique);
    assert.ok(actor.items.has("tech"));
    assert.equal(buffs(actor).length, 0);
  });

  it("still puts the buff on the target, saying that upkeep is manual", async () => {
    const technique = makeTechnique(
      { resource: "chakra", cost: "3" },
      { range: "Close", target: "One creature" },
    );
    const actor = makeActor([technique]);
    const enemy = makeActor([]);
    targets.push({ actor: enemy });
    await use(actor, technique);
    assert.deepEqual([buffs(actor).length, buffs(enemy).length], [0, 1]);
    assert.deepEqual(messages, ["NarutoD20.Maintenance.UpkeepOnTargets"]);
  });
});

describe("the upkeep of a rank follows its technique", () => {
  // The rules charge 1 chakra every round for rank 5.
  const useRank = async (maintenance, options = {}) => {
    const name = "GODAN JOURYOKU (RANK FIVE STRENGTH)";
    const technique = makeTechnique({ resource: "chakra", cost: "1", ...maintenance }, { name });
    const actor = makeActor([technique]);
    await applyTechniqueBuff(technique, actor, NO_LIMIT, options);
    assert.equal(buffs(actor)[0]?.system.level, 5);
    return actor;
  };
  const poolsUntil = async (actor, last) => {
    const pools = [];
    for (let round = 2; round <= last; round++) {
      await startTurn(actor, round);
      pools.push(state(actor).pool);
    }
    return pools;
  };

  it("from the first charge on", async () => {
    const actor = await useRank({ interval: 2, cost: "4" });
    assert.deepEqual(await poolsUntil(actor, 5), [20, 16, 16, 12]);
  });

  it("in its free rounds", async () => {
    const actor = await useRank({ freeRounds: 3 }, { freeUse: true });
    assert.deepEqual(await poolsUntil(actor, 5), [20, 20, 19, 18]);
  });

  it("when it costs HP", async () => {
    const actor = await useRank({ resource: "hp", cost: "2" });
    await startTurn(actor, 2);
    assert.deepEqual(state(actor), { pool: 20, hp: 48, active: 1 });
  });

  it("staying on for free when it has none", async () => {
    const actor = await useRank({ enabled: false });
    assert.deepEqual(await poolsUntil(actor, 7), [20, 20, 20, 20, 20, 20]);
    assert.equal(state(actor).active, 1);
    // Foundry merges flags: a buff from before the upkeep was turned off would keep its clock.
    assert.equal(buffs(actor)[0].flags[MODULE].maintenanceBuff.model, null);
  });
});

describe("temporary chakra gained each turn", () => {
  const start = async (options) => {
    const technique = makeTechnique({ resource: "hp", cost: "7", tempChakra: "3" });
    const actor = makeActor([technique], options);
    await use(actor, technique, ROUNDS("5"));
    return actor;
  };
  const temp = (actor) => actor.flags[MODULE].chakra.pool.temp;

  it("adds up from the turn after the technique was used", async () => {
    const actor = await start();
    assert.equal(temp(actor), 0);
    await startTurn(actor, 2);
    await startTurn(actor, 2);
    assert.deepEqual([temp(actor), state(actor).hp], [3, 43]);
    await startTurn(actor, 3);
    assert.deepEqual([temp(actor), state(actor).hp], [6, 36]);
  });

  it("leaves with the buff, and other temporary chakra stays", async () => {
    const actor = await start();
    actor.flags[MODULE].chakra.pool.temp = 5;
    await startTurn(actor, 2);
    assert.equal(temp(actor), 8);
    const [buff] = buffs(actor);
    actor.items.delete(buff.id);
    hooks.deleteItem(buff, {}, "user");
    await settle();
    assert.equal(temp(actor), 5);
  });

  it("is not gained when the damage ends the technique", async () => {
    const actor = await start({ hp: 7 });
    await startTurn(actor, 2);
    assert.deepEqual([temp(actor), state(actor).hp, state(actor).active], [0, 7, 0]);
  });
});
