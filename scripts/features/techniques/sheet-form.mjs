/**
 * What the technique sheet does to its form before PF1e and Foundry save it.
 */

import {
  applyWeaponAttackPreset,
  damagePartRowsFromForm,
  extractIndexedRows,
  extraAttacksArrayFromText,
} from "./weapon-attack-sheet.mjs";
import { keepStoredTraining } from "./training-mode.mjs";
import { typeCsvToArray } from "./weapon-attack-damage-parts.mjs";

const WEAPON_ATTACK = "system.weaponAttack";
const EMPOWER_TYPES = "system.automation.empower.damageTypes";
const IGNORE_PREREQUISITES = "system.learning.ignorePrerequisites";
const MINIMUM_MASTERY = /^system\.links\.prerequisites\.\d+\.minimumMastery$/;
const EXTRA_ATTACKS_TEXT = "weaponAttack-extraAttacksText";

/** The preset only fills in other fields; it is never saved. */
export const PRESET_FIELD = "weaponAttack-preset";

/** Prefix of the descriptor boxes. The descriptors themselves are saved as one set. */
export const DESCRIPTOR_FIELD = "technique-descriptor.";

const SPECIAL_DESCRIPTORS = {
  isHijutsu: "Hijutsu",
  isKinjutsu: "Kinjutsu",
  isCombination: "Combination",
};

/** Convert the flat form data, in place, to what the technique stores. */
export function processTechniqueFormData(data, item, { isGM }) {
  if (!isGM) delete data[IGNORE_PREREQUISITES];

  for (const key of Object.keys(data)) {
    if (!MINIMUM_MASTERY.test(key)) continue;
    data[key] = Math.max(0, Math.min(5, Math.floor(Number(data[key]) || 0)));
  }

  if (typeof data[EMPOWER_TYPES] === "string") {
    data[EMPOWER_TYPES] = data[EMPOWER_TYPES].split(",")
      .map((type) => type.trim())
      .filter(Boolean);
  }

  keepStoredTraining(data, item);
  processDescriptors(data, item);
  processWeaponAttack(data);
}

/** Descriptors without a box, such as a clan's Hijutsu, are kept. */
function processDescriptors(data, item) {
  const stored = new Set(item.system.descriptors ?? []);
  const next = new Set(stored);
  for (const [key, checked] of Object.entries(data)) {
    if (!key.startsWith(DESCRIPTOR_FIELD)) continue;
    delete data[key];
    const descriptor = key.slice(DESCRIPTOR_FIELD.length);
    if (checked) next.add(descriptor);
    else next.delete(descriptor);
  }
  if (next.size === stored.size && [...next].every((descriptor) => stored.has(descriptor))) return;

  data["system.descriptors"] = [...next];
  for (const [flag, descriptor] of Object.entries(SPECIAL_DESCRIPTORS)) {
    data[`system.${flag}`] = next.has(descriptor);
  }
}

function processWeaponAttack(data) {
  delete data[PRESET_FIELD];
  // Without its fields in the form, an empty list would erase the stored rows.
  if (!(`${WEAPON_ATTACK}.enabled` in data)) return;

  data[`${WEAPON_ATTACK}.extraAttacks`] = extraAttacksArrayFromText(data[EXTRA_ATTACKS_TEXT]);
  delete data[EXTRA_ATTACKS_TEXT];
  for (const list of ["damageParts", "nonCritDamageParts"]) {
    const path = `${WEAPON_ATTACK}.${list}`;
    data[path] = damagePartRowsFromForm(extractIndexedRows(data, path));
  }
}

/** Form field behind each value a preset may set. */
const PRESET_TARGETS = {
  extraAttacksText: EXTRA_ATTACKS_TEXT,
  ...Object.fromEntries(
    [
      "enabled",
      "filter",
      "damageMode",
      "held",
      "charge",
      "iteratives",
      "attackBonus",
      "suppressNaturalAttack",
      "suppressAbilityDamage",
      "suppressDamageBonuses",
    ].map((key) => [key, `${WEAPON_ATTACK}.${key}`]),
  ),
};

/** Fill the weapon attack fields in from a preset. */
export function applyPresetToForm(form, preset) {
  const fields = Object.entries(PRESET_TARGETS).map(([key, name]) => [
    key,
    form.elements.namedItem(name),
  ]);
  const property = (field) => (field.type === "checkbox" ? "checked" : "value");
  const current = Object.fromEntries(fields.map(([key, field]) => [key, field[property(field)]]));
  const next = applyWeaponAttackPreset(preset, current);
  for (const [key, field] of fields) field[property(field)] = next[key];
}

/** Damage rows as typed, by index, so a row that was not saved yet keeps its place. */
export function readDamageRows(form, list) {
  const rows = [];
  for (const li of form.querySelectorAll(`[data-damage-list="${list}"] [data-index]`)) {
    const [formula, types] = ["formula", "types"].map(
      (key) => li.querySelector(`input[name$=".${key}"]`).value,
    );
    rows[Number(li.dataset.index)] = { formula, types: typeCsvToArray(types) };
  }
  return Array.from(rows, (row) => row ?? { formula: "", types: [] });
}
