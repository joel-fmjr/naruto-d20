import {
  legacyFormulaToDamageParts,
  normalizeDamagePartDraftRows,
} from "./weapon-attack-damage-parts.mjs";

const LEGACY_MAINTENANCE_KEYS = [
  "stanceMode",
  "stanceUpkeep",
  "elementChoice",
  "upkeepFormula",
  "upkeepMode",
  "upkeepWaiverStep",
  "elementDoubleStep",
];

export function legacyAutomationToMaintenance(automation = {}) {
  if (!LEGACY_MAINTENANCE_KEYS.some((key) => Object.hasOwn(automation, key))) return null;

  const upkeep = automation.stanceUpkeep === true;
  const element = automation.elementChoice === true;
  const choice = automation.stanceMode === true ? "mode" : "";
  const policy = automation.upkeepMode === "forced" ? "forced" : "prompt";

  return {
    enabled: upkeep || element || Boolean(choice),
    resource: upkeep ? "hp" : "",
    cost: upkeep ? String(automation.upkeepFormula ?? "1d4") : "",
    policy,
    interval: 1,
    waiver: upkeep && policy === "prompt" ? "step" : "",
    waiverStep: Number(automation.upkeepWaiverStep ?? 2) || 0,
    freeRounds: 5,
    choice,
    element,
    elementDoubleStep: Number(automation.elementDoubleStep ?? 5) || 0,
  };
}

/**
 * Fill in place whatever a technique's `system` data is missing.
 *
 * The defaults come from the schema's `initial` values, so a new field only has
 * to be declared in model.mjs. Synckit relies on this: it fills both sides of its
 * comparison, and a field left out would flag techniques nobody edited.
 *
 * @param {object} system - Source data, or the live model.
 * @param {object} options
 * @param {foundry.data.fields.SchemaField} options.schema - The technique model's schema.
 * @param {"array"|"set"} [options.collectionType] - Shape of `tags` and `descriptors`.
 * @returns {object} The same object.
 */
export function applyTechniqueSystemDefaults(system, { schema, collectionType = "array" }) {
  system.tags = normalizeCollection(system.tags, collectionType);
  system.descriptors = normalizeCollection(system.descriptors, collectionType);
  addDescriptorFlag(system, "isHijutsu", "Hijutsu");
  addDescriptorFlag(system, "isKinjutsu", "Kinjutsu");
  addDescriptorFlag(system, "isCombination", "Combination");

  normalizeWeaponAttackDamage((system.weaponAttack ??= {}));

  fillFromSchema(system, schema);
  return system;
}

function fillFromSchema(data, schema) {
  const { SchemaField } = foundry.data.fields;
  for (const [name, field] of Object.entries(schema.fields)) {
    if (field instanceof SchemaField) fillFromSchema((data[name] ??= {}), field);
    else data[name] ??= initialValue(field, data);
  }
}

/** Optional lists and objects have no initial value in Foundry; ours start empty. */
function initialValue(field, data) {
  const { ArrayField, ObjectField } = foundry.data.fields;
  const initial = field.getInitialValue(data);
  if (field instanceof ArrayField) return Array.from(initial ?? []);
  if (field instanceof ObjectField) return { ...initial };
  return initial;
}

/** Convert the old damage formulas to rows and drop the empty rows. */
function normalizeWeaponAttackDamage(weaponAttack) {
  for (const [rows, legacyFormula] of [
    ["damageParts", "damageBonus"],
    ["nonCritDamageParts", "nonCritDamageBonus"],
  ]) {
    weaponAttack[rows] = normalizeDamagePartDraftRows(
      weaponAttack[rows]?.length
        ? weaponAttack[rows]
        : legacyFormulaToDamageParts(weaponAttack[legacyFormula]),
    );
    delete weaponAttack[legacyFormula];
  }
}

function normalizeCollection(value, collectionType) {
  const values =
    value instanceof Set
      ? Array.from(value)
      : Array.isArray(value)
        ? value
        : Object.values(value ?? {});
  return collectionType === "set" ? new Set(values) : values;
}

function addDescriptorFlag(system, flag, descriptor) {
  if (!system[flag]) return;
  if (system.descriptors instanceof Set) {
    system.descriptors.add(descriptor);
  } else if (!system.descriptors.includes(descriptor)) {
    system.descriptors.push(descriptor);
  }
}
