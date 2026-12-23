/**
 * PF1e 12.1's action use, reduced to what our technique attacks touch: damage
 * parts are models, `types` is a Set, and some values are read from the action
 * before our hook runs. The real classes are exercised in Foundry.
 */

/** Like PF1e: fails on a part without a `types` list, and `parsed` only exists here. */
export class DamagePartModel {
  constructor(source) {
    this.formula = source.formula;
    this.types = new Set(source.types.filter((type) => type?.length > 0));
  }
  get parsed() {
    return { all: [...this.types] };
  }
}

export const damagePart = (formula, ...types) => new DamagePartModel({ formula, types });

/** Throws the way PF1e's labels do when a part is not a model. */
export const readParts = (parts) =>
  parts.map((part) => `${part.formula}:${part.parsed.all.join("+")}`);

/** An action as PF1e prepares it. `_source` keeps what the user really set. */
export function makeAction(id, data = {}) {
  const fields = ({ ability = {}, damage = {}, ...rest }) => ({
    id,
    name: id,
    hasAttack: true,
    actionType: "mwak",
    touch: false,
    attackBonus: "",
    critConfirmBonus: "",
    range: { units: "melee", maxIncrements: 1 },
    target: {},
    notes: { effect: [], footer: [] },
    save: {},
    extraAttacks: { type: "standard" },
    naturalAttack: { primary: true, secondary: { damageMult: 0.5 } },
    ability: {
      attack: "str",
      damage: "str",
      damageMult: 1,
      critRange: 20,
      critMult: 2,
      ...ability,
    },
    damage: { parts: [], critParts: [], nonCritParts: [], ...damage },
    _source: { ability: { ...ability } },
    getDC: () => 10,
    ...rest,
  });
  return {
    ...fields(data),
    prepareData() {},
    /** What any update of the actor or item does to PF1e 12's live actions, even without changes. */
    replaceSource(changes = {}) {
      Object.assign(this, fields({ ...data, ...changes }));
      this.prepareData();
    },
  };
}

/** What PF1e has built when it calls `pf1.action.init`. */
export function makeActionUse(action, { item = action.item, actor = item?.actor } = {}) {
  const rollData = {
    size: 4,
    dcBonus: 0,
    item: { size: 4 },
    action: {
      ...action,
      ability: { ...action.ability },
      damage: { ...action.damage, parts: [...action.damage.parts] },
    },
  };
  return {
    actor,
    item,
    action,
    shared: {
      action,
      rollData,
      attackBonus: [],
      damageBonus: [],
      attacks: [],
      templateData: {},
      messageData: {},
      overrides: {},
      config: {
        touch: action.touch,
        damageAbilityMultiplier: action._source.ability.damageMult,
        rangeIncrement: action.range.maxIncrements > 1 ? 3 : 1,
      },
    },
    prepareRange() {},
    async generateAttacks() {
      return this.shared.attacks;
    },
    async getMessageData() {},
  };
}

export const EXTRA_ATTACKS = {
  standard: { iteratives: true, manual: false },
  advanced: { iteratives: true, manual: true },
  custom: { iteratives: false, manual: true },
};
