import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import { answerDialogs, escapeHTML } from "./support/fake-applications.mjs";
import {
  DamagePartModel,
  damagePart,
  EXTRA_ATTACKS,
  makeAction,
  makeActionUse,
  readParts,
} from "./support/fake-pf1-action.mjs";

import { createDamagePart } from "../scripts/features/techniques/weapon-attack-damage-parts.mjs";
import {
  applyTechniqueElementDamageToActionUse,
  getTechniqueWeaponAttackConfig,
  rollSelectedWeaponAttackWithTechnique,
} from "../scripts/features/techniques/weapon-attack.mjs";
import { applyEmpowerDamage } from "../scripts/features/techniques/action-use-adjustments.mjs";

// Foundry's own addition to Math.
Math.clamp ??= (value, min, max) => Math.min(Math.max(value, min), max);

const originals = {};
let hooks;
beforeEach(() => {
  for (const key of ["pf1", "game", "ui", "Hooks", "foundry"]) originals[key] = globalThis[key];
  hooks = {};
  globalThis.Hooks = {
    on: (name, fn) => (hooks[name] = fn),
    off: (name) => delete hooks[name],
  };
  globalThis.ui = { notifications: { warn() {} } };
  globalThis.game = { i18n: { localize: (key) => key, format: (key) => key } };
  globalThis.foundry = {
    ...originals.foundry,
    utils: { ...originals.foundry.utils, escapeHTML, deepClone: structuredClone },
  };
  globalThis.pf1 = {
    models: { action: { DamagePartModel } },
    config: { extraAttacks: EXTRA_ATTACKS },
    utils: { formula: { unflair: (formula) => formula.replace(/\[[^\]]*\]/g, "") } },
  };
});
afterEach(() => {
  for (const [key, value] of Object.entries(originals)) globalThis[key] = value;
});

describe("creating a damage part", () => {
  it("gives PF1e a model, with or without types", () => {
    assert.deepEqual(readParts([createDamagePart({ formula: "1d6", types: ["fire"] })]), [
      "1d6:fire",
    ]);
    assert.deepEqual(readParts([createDamagePart({ formula: "2" })]), ["2:"]);
  });

  it("reads types from a Set or a list and drops empty ones", () => {
    const part = createDamagePart({ formula: "1", types: new Set(["cold", "electricity", ""]) });
    assert.deepEqual([...part.types], ["cold", "electric"]);
  });
});

describe("empowering damage", () => {
  const empower = { steps: 2, damageFormula: "2d6[Empower]", damageTypes: ["fire"] };

  it("adds a typed part and removes it afterwards", () => {
    const action = makeAction("a", { damage: { parts: [damagePart("1d6", "fire")] } });
    const cleanup = [];
    applyEmpowerDamage(makeActionUse(action), empower, cleanup);
    assert.deepEqual(readParts(action.damage.parts), ["1d6:fire", "2d6[Empower]:fire"]);
    cleanup.forEach((restore) => restore());
    assert.deepEqual(readParts(action.damage.parts), ["1d6:fire"]);
  });

  it("joins the first part when it has no type of its own", () => {
    const action = makeAction("a", { damage: { parts: [damagePart("1d6", "slashing")] } });
    const actionUse = makeActionUse(action);
    applyEmpowerDamage(actionUse, { ...empower, damageTypes: [] }, []);
    assert.deepEqual(actionUse.shared.damageBonus, ["2d6[Empower]"]);
    assert.equal(action.damage.parts.length, 1);
  });
});

describe("a technique striking with a weapon", () => {
  /** Runs one strike. `inspect` sees the action use as PF1e would roll it. */
  async function strike({
    weaponAttack,
    weaponAction = {},
    techniqueAction = {},
    technique: techniqueData = {},
    weapon: weaponData = {},
    empower = null,
    inspect = () => {},
    onPrepareRange = () => {},
    outcome,
  }) {
    const actor = { id: "actor1", name: "Ninja", changes: [], flags: {}, system: {} };
    const weapon = {
      id: "sword",
      name: "Sword",
      img: "sword.png",
      type: "weapon",
      actor,
      system: { equipped: true, identified: true },
      ...weaponData,
    };
    const action = makeAction("slash", {
      damage: { parts: [damagePart("1d6", "slashing")] },
      ...weaponAction,
    });
    action.item = weapon;
    weapon.actions = [action];
    actor.itemTypes = { weapon: [weapon], attack: [] };
    actor.items = [];

    const technique = {
      id: "tech1",
      name: "Jiki-Uchi",
      img: "tech.png",
      type: "naruto-d20.technique",
      actor,
      getName: () => "Jiki-Uchi",
      toObject: () => ({ name: "Jiki-Uchi", type: "naruto-d20.technique" }),
      system: {
        automation: {},
        getChatData: async (options) => {
          technique.chatOptions = options;
          return {
            identifiedDescription: "<p>Technique text</p>",
            unidentifiedDescription: "",
            summary: "",
            summaryOnly: false,
            properties: [{ id: "common", value: [{ text: "Range: 60 ft." }] }],
          };
        },
        weaponAttack: {
          enabled: true,
          filter: "meleeWeapon",
          damageMode: "add",
          damageParts: [],
          nonCritDamageParts: [],
          extraAttacks: [],
          ...weaponAttack,
        },
        ...techniqueData,
      },
    };
    const own = makeAction("perform", { description: "<p>Strike</p>", ...techniqueAction });
    own.item = technique;

    const seen = {};
    weapon.use = async (options) => {
      seen.options = options;
      const actionUse = makeActionUse(action);
      actionUse.prepareRange = () => onPrepareRange(action);
      hooks["pf1.action.init"](actionUse);
      seen.actionUse = actionUse;
      await inspect(actionUse, action);
      if (outcome instanceof Error) throw outcome;
      return outcome === undefined ? actionUse : outcome;
    };
    answerDialogs({ press: "roll", fields: { "weapon-attack-choice": 0 } });
    const before = structuredClone(plain(action));
    try {
      seen.result = await rollSelectedWeaponAttackWithTechnique({
        technique,
        techniqueAction: own,
        actor,
        config: getTechniqueWeaponAttackConfig(technique),
        event: "click",
        empower,
      });
    } catch (error) {
      if (error !== outcome) throw error;
      seen.error = error;
    }
    return { ...seen, before, after: plain(action), action, own, technique };
  }

  /** The action's data without its links and methods, parts written out. */
  const plain = ({ damage, ...action }) => ({
    ...JSON.parse(JSON.stringify(action, (key, value) => (key === "item" ? undefined : value))),
    damage: {
      parts: readParts(damage.parts),
      critParts: readParts(damage.critParts),
      nonCritParts: readParts(damage.nonCritParts),
    },
  });

  it("adds its damage as parts PF1e can read, with the weapon's type when it has none", async () => {
    let parts, nonCrit;
    await strike({
      weaponAttack: {
        damageParts: [
          { formula: "2", types: [] },
          { formula: "1d4", types: ["cold"] },
        ],
        nonCritDamageParts: [{ formula: "1d6", types: [] }],
      },
      inspect: (_use, action) => {
        parts = readParts(action.damage.parts);
        nonCrit = readParts(action.damage.nonCritParts);
      },
    });
    assert.deepEqual(parts, ["1d6:slashing", "2:slashing", "1d4:cold"]);
    assert.deepEqual(nonCrit, ["1d6:slashing"]);
  });

  it("takes over damage, touch and the ability multiplier when it replaces the attack", async () => {
    let during, config;
    await strike({
      weaponAttack: { damageMode: "replace" },
      weaponAction: { ability: { damageMult: 1.5 } },
      techniqueAction: {
        touch: true,
        ability: { damage: "", critRange: 20 },
        damage: { parts: [damagePart("2d6", "electric")] },
        range: { units: "touch" },
      },
      inspect: (use, action) => {
        during = plain(action);
        config = { ...use.shared.config };
        assert.deepEqual(readParts(use.shared.rollData.action.damage.parts), ["2d6:electric"]);
        assert.equal(use.shared.rollData.action.ability.damage, "");
      },
    });
    assert.deepEqual(during.damage.parts, ["2d6:electric"]);
    assert.equal(during.ability.damage, "");
    assert.equal(during.range.units, "touch");
    // PF1e reads both of these from the weapon before our hook runs.
    assert.equal(config.touch, true);
    // A technique is not held: without a multiplier of its own it is ×1, whatever the weapon says.
    assert.equal(config.damageAbilityMultiplier, 1);
    assert.equal(during.ability.damageMult, 1);
  });

  it("keeps the technique's own ability multiplier when it replaces the attack", async () => {
    let config;
    await strike({
      weaponAttack: { damageMode: "replace" },
      techniqueAction: { ability: { damageMult: 1.5 } },
      inspect: (use) => (config = { ...use.shared.config }),
    });
    assert.equal(config.damageAbilityMultiplier, 1.5);
  });

  it("measures range increments again with the technique's range", async () => {
    const seen = [];
    const { actionUse } = await strike({
      weaponAttack: { damageMode: "replace" },
      weaponAction: { range: { units: "ft", value: "10", maxIncrements: 5 } },
      techniqueAction: { range: { units: "ft", value: "60", maxIncrements: 1 } },
      onPrepareRange: (action) => seen.push(action.range.value),
    });
    // The fake weapon was three increments away before our hook ran.
    assert.equal(actionUse.shared.config.rangeIncrement, 1);
    assert.deepEqual(seen, ["60"]);
  });

  it("splits a replaced attack between two stance elements without touching the technique", async () => {
    let parts, rolled;
    const { own } = await strike({
      weaponAttack: { damageMode: "replace" },
      techniqueAction: { damage: { parts: [damagePart("2d6"), damagePart("1", "acid")] } },
      inspect: (use, action) => {
        const cleanup = [];
        applyTechniqueElementDamageToActionUse(use, ["fire", "cold"], cleanup);
        parts = readParts(action.damage.parts);
        rolled = readParts(use.shared.rollData.action.damage.parts);
        cleanup.reverse().forEach((restore) => restore());
      },
    });
    assert.deepEqual(parts, ["1d6:fire", "1d6:cold", "1:acid"]);
    assert.deepEqual(rolled, parts);
    assert.deepEqual(readParts(own.damage.parts), ["2d6:", "1:acid"]);
  });

  it("keeps the bonus of each extra attack, which PF1e 12.1 drops", async () => {
    let bonuses, type;
    await strike({
      weaponAttack: {
        iteratives: false,
        extraAttacks: [
          { name: "Second", formula: "-5" },
          { name: "Third", formula: "0" },
        ],
      },
      inspect: async (use, action) => {
        type = action.extraAttacks.type;
        // PF1e's own result: the attacks exist, their formulas do not.
        use.shared.attacks = [{ manualIndex: null, bonuses: [] }].concat(
          action.extraAttacks.manual.map((_attack, manualIndex) => ({
            manualIndex,
            bonuses: [],
            _resolveBonuses() {
              for (const bonus of this.bonuses) bonus.value = bonus.formula;
            },
          })),
        );
        await use.generateAttacks();
        bonuses = use.shared.attacks.map((attack) => attack.bonuses.map((bonus) => bonus.value));
      },
    });
    assert.equal(type, "custom");
    assert.deepEqual(bonuses, [[], ["-5"], ["0"]]);
  });

  it("asks PF1e for the hold and the charge directly", async () => {
    const { options } = await strike({ weaponAttack: { held: "twohanded", charge: true } });
    assert.equal(options.held, "twohanded");
    assert.equal(options.charge, true);
    assert.equal(options.event, "click");
    assert.equal(options.actionId, "slash");
    assert.ok(!("options" in options) && !("ev" in options));
  });

  const everything = {
    weaponAttack: {
      damageMode: "replace",
      damageParts: [{ formula: "2", types: ["cold"] }],
      nonCritDamageParts: [{ formula: "1d6", types: [] }],
      extraAttacks: [{ name: "Second", formula: "-5" }],
      suppressNaturalAttack: true,
      suppressAbilityDamage: true,
      suppressDamageBonuses: true,
      attackBonus: "1",
    },
    technique: {
      attackAdjustments: { sizeBonus: 1, critConfirmBonus: "2" },
      automation: { damageTransform: { enabled: true, multiplier: 2, damageType: "piercing" } },
    },
    techniqueAction: {
      save: { type: "fort", dc: "0" },
      damage: { parts: [damagePart("2d6", "electric")] },
    },
    empower: { steps: 1, damageFormula: "1d6", damageTypes: ["fire"] },
  };

  it("keeps its changes when PF1e rebuilds the action during the attack", async () => {
    let changed;
    const { before, after } = await strike({
      ...everything,
      inspect: (_use, action) => {
        changed = plain(action);
        action.replaceSource();
        assert.deepEqual(plain(action), changed);
        action.replaceSource();
        assert.deepEqual(plain(action), changed);
      },
    });
    assert.notDeepEqual(changed, before);
    assert.deepEqual(after, before);
  });

  it("leaves the weapon with what was edited during the attack", async () => {
    let during;
    const edited = { parts: [damagePart("1d8", "slashing")] };
    const { action } = await strike({
      ...everything,
      inspect: (_use, weaponAction) => {
        weaponAction.replaceSource({ damage: edited });
        during = readParts(weaponAction.damage.parts);
      },
    });
    assert.ok(during.includes("2d6:electric"), "the technique's damage still rolls");
    assert.deepEqual(readParts(action.damage.parts), ["1d8:slashing"]);
    action.replaceSource();
    assert.deepEqual(readParts(action.damage.parts), ["1d6:slashing"], "nothing is kept after");
  });

  for (const [label, outcome] of [
    ["after the attack", undefined],
    ["when the player closes the dialog", null],
    ["when the attack throws", new Error("PF1e failed")],
  ]) {
    it(`leaves the weapon as it was ${label}`, async () => {
      let changed;
      const result = await strike({
        ...everything,
        outcome,
        inspect: (_use, action) => (changed = plain(action)),
      });
      assert.ok(changed, "the hook ran");
      assert.notDeepEqual(changed, result.before);
      assert.deepEqual(result.after, result.before);
      assert.deepEqual(hooks, {});
      assert.equal(result.error, outcome instanceof Error ? outcome : undefined);
    });
  }

  describe("its card", () => {
    const card = (extra = {}) =>
      strike({
        weaponAttack: {},
        ...extra,
        inspect: async (use) => {
          // Runs PF1e's own part first, filled with the weapon.
          const { templateData, messageData } = use.shared;
          Object.assign(templateData, {
            name: "Sword (slash)",
            identified: extra.weapon?.system.identified !== false,
            description: { normal: "", identified: "Sword text" },
            actionDescription: "Slash text",
            properties: [
              { css: "common-notes", value: [{ text: "Range: 60 ft." }, { text: "Power Attack" }] },
            ],
          });
          messageData.system = { item: { id: "sword" }, action: { id: "slash" } };
          await use.getMessageData();
        },
      });

    it("shows the technique in PF1e 12's shape", async () => {
      const { actionUse, technique } = await card();
      const { templateData, messageData } = actionUse.shared;
      assert.equal(templateData.name, "Jiki-Uchi (perform)");
      assert.deepEqual(templateData.description, {
        normal: "",
        identified: "<p>Technique text</p>",
      });
      assert.equal(templateData.actionDescription, "<p>Strike</p>");
      assert.equal(templateData.header.image, "tech.png");
      assert.equal(templateData.item.name, "Jiki-Uchi");
      assert.deepEqual(templateData.properties[0].value, [
        { text: "Range: 60 ft." },
        { text: "Power Attack" },
      ]);
      assert.equal(messageData.system.item.id, "tech1");
      assert.equal(messageData.system.action.id, "perform");
      assert.equal(technique.chatOptions.actionId, "perform");
    });
  });
});
