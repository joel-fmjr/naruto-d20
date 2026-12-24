import {
  legacyFormulaToDamageParts,
  normalizeDamagePartDraftRows,
} from "./weapon-attack-damage-parts.mjs";

export const LEGACY_MAINTENANCE_KEYS = [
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
 * Our own defaults come from the schema's `initial` values, so a new field only
 * has to be declared in model.mjs. PF1e's fields have none: those are listed here.
 * Synckit relies on this: it fills both sides of its comparison, and a field left
 * out would flag techniques nobody edited.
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

  fillPf1Fields(system);
  fillFromSchema(system, schema);
  return system;
}

function fillPf1Fields(system) {
  system.description ??= {};
  system.description.value ??= "";
  system.description.summary ??= "";
  system.description.instructions ??= "";

  system.flags ??= {};
  system.flags.boolean ??= [];
  system.flags.dictionary ??= {};

  system.links ??= {};
  system.links.prerequisites ??= [];
  system.links.supplements ??= [];
  system.links.children ??= [];

  system.changes ??= {};
  system.scriptCalls ??= {};
  system.actions ??= {};

  system.uses ??= {};
  system.uses.value ??= null;
  system.uses.maxFormula ??= "";
  system.uses.per ??= "";
  system.uses.cost ??= "";
  system.uses.rechargeFormula ??= "";
}

function fillFromSchema(data, schema) {
  const { SchemaField } = foundry.data.fields;
  for (const [name, field] of Object.entries(schema.fields)) {
    if (field instanceof SchemaField) {
      // PF1e takes a missing block as "not used", so an empty one must not appear.
      const block = data[name] ?? {};
      fillFromSchema(block, field);
      if (Object.keys(block).length) data[name] ??= block;
      continue;
    }
    if (data[name] !== undefined && data[name] !== null) continue;
    const initial = field.getInitialValue(data);
    if (initial !== undefined) data[name] = initial;
  }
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
