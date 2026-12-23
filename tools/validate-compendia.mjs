/**
 * Validate unpacked compendium source JSON for the Naruto D20 module.
 *
 * This is intentionally lightweight: it catches structural mistakes that break
 * Foundry/PF1e runtime behavior without trying to fully reimplement PF1e or the
 * Technique TypeDataModel.
 *
 * Usage:
 *   node tools/validate-compendia.mjs
 *   node tools/validate-compendia.mjs --strict-warnings
 */

import { existsSync, readFileSync, readdirSync } from "fs";
import { dirname, join, relative, resolve } from "path";
import { fileURLToPath } from "url";
import { expandOccupationFeatOptions } from "../scripts/data/item-grants.mjs";
import { renameSkill, SKILL_RENAMES, TARGET_RENAMES } from "../scripts/dev/v11-ids.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = resolve(__dirname, "..");
const DEFAULT_SOURCE_ROOT = join(DEFAULT_ROOT, "packs/_source");

const ACTION_ID_RE = /^[A-Za-z0-9]+$/;

const PACKS = [
  { name: "skills", dir: "skills", type: "skill" },
  { name: "techniques", dir: "techniques", type: "naruto-d20.technique" },
  { name: "feats", dir: "feats", type: "feat" },
  { name: "technique-buffs", dir: "technique-buffs", type: "buff" },
  { name: "equipments", dir: "equipments", type: null },
  { name: "occupations", dir: "occupations", type: "feat" },
  { name: "occupations-community", dir: "occupations-community", type: "feat" },
  { name: "classes", dir: "classes", type: "class" },
  { name: "symbiote-swarms", dir: "symbiote-swarms", type: "npc" },
];

/** Fields that PF1e v12 stores as records keyed by row ID. */
const RECORD_FIELDS = ["actions", "changes", "contextNotes", "scriptCalls"];

const DISCIPLINES = new Set([
  "Chakra Control",
  "Fuinjutsu",
  "Genjutsu",
  "Ninjutsu",
  "Taijutsu",
  "Hachimon Tonkou",
  "Training",
  "",
]);

const COMPLEXITIES = new Set([
  "Extremely Easy",
  "Very Easy",
  "Easy",
  "E-Class",
  "D-Class",
  "C-Class",
  "B-Class",
  "A-Class",
  "S-Class",
  "SS-Class",
  "Epic",
]);

const AUTOMATION_TARGET_MODES = new Set(["auto", "self", "selected"]);
const EMPOWER_MODES = new Set(["damageBonus"]);
const ATTACK_TYPES = new Set(["mwak", "rwak", "twak", "msak", "rsak"]);
const DAMAGE_TYPES = new Set([
  "acid",
  "bludgeoning",
  "cold",
  "electric",
  "fire",
  "force",
  "holy",
  "negative",
  "piercing",
  "positive",
  "slashing",
  "sonic",
  "untyped",
  "earth",
  "water",
  "wind",
]);
const WEAPON_ATTACK_DAMAGE_MODES = new Set(["add", "replace"]);
const WEAPON_ATTACK_FILTERS = new Set([
  "meleeWeapon",
  "rangedWeapon",
  "thrownWeapon",
  "unarmedOnly",
  "meleeOrUnarmed",
]);
const TRAINING_WEIGHT_TABLE = Object.freeze({
  1: Object.freeze({ weight: 25, rankPenalty: 1, learnBonus: 1 }),
  2: Object.freeze({ weight: 37.5, rankPenalty: 2, learnBonus: 2 }),
  3: Object.freeze({ weight: 50, rankPenalty: 3, learnBonus: 3 }),
  4: Object.freeze({ weight: 62.5, rankPenalty: 4, learnBonus: 4 }),
  5: Object.freeze({ weight: 75, rankPenalty: 5, learnBonus: 5 }),
  6: Object.freeze({ weight: 150, rankPenalty: 6, learnBonus: 5 }),
  7: Object.freeze({ weight: 250, rankPenalty: 8, learnBonus: 5 }),
  8: Object.freeze({ weight: 500, rankPenalty: 10, learnBonus: 5 }),
});

const docsByPack = new Map();
const foldersByPack = new Map();
const issues = [];
let activeRoot = DEFAULT_ROOT;
let activeSourceRoot = DEFAULT_SOURCE_ROOT;

function addIssue(severity, pack, file, message) {
  issues.push({ severity, pack, file, message });
}

function error(pack, file, message) {
  addIssue("error", pack, file, message);
}

function warn(pack, file, message) {
  addIssue("warning", pack, file, message);
}

function rel(path) {
  return relative(activeRoot, path);
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim() !== "";
}

function isIntegerInRange(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max;
}

function normalizeLookupName(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/['']/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function readPack({ name, dir, type }) {
  const packDir = join(activeSourceRoot, dir);
  const docs = [];
  const folders = [];
  if (!existsSync(packDir)) {
    error(name, dir, `missing source directory ${rel(packDir)}`);
    docsByPack.set(name, docs);
    foldersByPack.set(name, folders);
    return docs;
  }

  for (const filename of readdirSync(packDir)
    .filter((f) => f.endsWith(".json"))
    .sort()) {
    const path = join(packDir, filename);
    let doc;
    try {
      doc = JSON.parse(readFileSync(path, "utf8"));
    } catch (err) {
      error(name, filename, `invalid JSON: ${err.message}`);
      continue;
    }

    if (isFolderDoc(doc)) {
      folders.push({ doc, filename, path, packName: name });
      continue;
    }

    docs.push({ doc, filename, path, expectedType: type, packName: name });
  }

  docsByPack.set(name, docs);
  foldersByPack.set(name, folders);
  return docs;
}

function isFolderDoc(doc) {
  return doc?._key?.startsWith?.("!folders!") || doc?.type === "Folder";
}

function validateCommon({ doc, filename, packName, expectedType }) {
  if (expectedType !== null && doc.type !== expectedType) {
    error(packName, filename, `expected type "${expectedType}", got "${doc.type ?? "<missing>"}"`);
  }

  if (!isNonEmptyString(doc._id)) error(packName, filename, "missing non-empty _id");
  if (!isNonEmptyString(doc.name)) error(packName, filename, "missing non-empty name");
  if (!isPlainObject(doc.system)) error(packName, filename, "missing system object");

  const collection = Array.isArray(doc.items) ? "actors" : "items";
  if (
    isNonEmptyString(doc._id) &&
    doc._key !== undefined &&
    doc._key !== `!${collection}!${doc._id}`
  ) {
    warn(packName, filename, `_key "${doc._key}" does not match _id "${doc._id}"`);
  }

  validateSystem(packName, filename, doc);
  for (const item of doc.items ?? []) {
    const from = issues.length;
    validateSystem(packName, filename, item);
    for (const issue of issues.slice(from)) issue.message = `${item.name}: ${issue.message}`;
  }
}

/** `pf1.config.weaponProperties` of PF1e 12.1. */
const WEAPON_PROPERTIES = new Set(
  "ato blc brc dea dst dbl dis fin frg grp imp mnk nnl prf rch sct sma slf snd spc thr trp".split(
    " ",
  ),
);

/** `pf1.config.weaponProficiencies` of PF1e 12.1, and the ones `registerWeaponConfig` adds. */
const WEAPON_PROFICIENCIES = new Set([
  "simple",
  "martial",
  "firearm",
  "siege",
  "heavy",
  "ninWeapons",
  "archaicWeapons",
  "exoticWeapons",
]);

/** Checks that apply to any item, also inside an actor, and to actors themselves. */
function validateSystem(packName, filename, doc) {
  const system = doc.system ?? {};
  if (Object.keys(system._pending ?? {}).length) {
    error(packName, filename, "system._pending holds an unsaved conversion");
  }
  for (const field of RECORD_FIELDS) {
    if (system[field] !== undefined && !isPlainObject(system[field])) {
      error(packName, filename, `system.${field} must be a record, as in PF1e v12`);
    }
  }

  validateActions(packName, filename, system.actions, {
    technique: doc.type === "naruto-d20.technique",
    range: system.range,
    suppressedAbilityDamage: system.weaponAttack?.suppressAbilityDamage ?? false,
  });
  validateChanges(packName, filename, system.changes);
  for (const [id, note] of recordEntries(system.contextNotes)) {
    validateTarget(packName, filename, `system.contextNotes.${id}`, note?.target);
  }
  validateClassSkills(packName, filename, system.classSkills);
  if (doc.type === "class" && !isNonEmptyString(system.tag)) {
    error(packName, filename, "class is missing system.tag, so PF1e leaves it out of its lists");
  }
  if (doc.type === "weapon" && (system.subType ?? "misc") === "misc") {
    error(packName, filename, 'weapon needs a system.subType, such as "simple", for proficiency');
  }
  if (doc.type === "weapon") {
    validateKnownIds(packName, filename, "properties", system.properties, WEAPON_PROPERTIES);
  }
  if (doc.type === "class") {
    validateKnownIds(packName, filename, "weaponProf", system.weaponProf, WEAPON_PROFICIENCIES);
  }
  validateLinks(packName, filename, system.links, {
    needIds: doc.type === "naruto-d20.technique",
  });
}

/** PF1e keeps an unknown ID without complaint, but nothing answers to it. */
function validateKnownIds(packName, filename, field, ids, known) {
  if (ids === undefined) return;
  if (!Array.isArray(ids)) {
    error(packName, filename, `system.${field} must be a list of IDs`);
    return;
  }
  const unknown = ids.filter((id) => !known.has(id));
  if (unknown.length) {
    error(packName, filename, `system.${field} has unknown IDs: ${unknown.join(", ")}`);
  }
}

/** Rows of a record. Lists are already reported by validateSystem. */
function recordEntries(record) {
  return isPlainObject(record) ? Object.entries(record) : [];
}

function validateRow(packName, filename, prefix, id, row) {
  if (!isPlainObject(row)) {
    error(packName, filename, `${prefix} must be an object`);
    return false;
  }
  if (row._id !== undefined && row._id !== id) {
    error(packName, filename, `${prefix} has another _id "${row._id}"`);
  }
  return true;
}

function validateTarget(packName, filename, prefix, target) {
  if (!isNonEmptyString(target)) return;
  const skill = target.startsWith("skill.") ? target.slice("skill.".length) : null;
  if (TARGET_RENAMES[target]) {
    error(packName, filename, `${prefix} uses "${target}", use "${TARGET_RENAMES[target]}"`);
  } else if (skill && renameSkill(skill) !== skill) {
    error(packName, filename, `${prefix} uses "${target}", use "skill.${renameSkill(skill)}"`);
  }
}

function validateFormulaSkills(packName, filename, prefix, formula) {
  for (const [path, id] of String(formula ?? "").matchAll(/@skills?\.(\w+)/g)) {
    if (SKILL_RENAMES[id]) error(packName, filename, `${prefix} formula uses old skill "${path}"`);
  }
}

function validateClassSkills(packName, filename, classSkills) {
  if (classSkills === undefined) return;
  if (!Array.isArray(classSkills)) {
    error(packName, filename, "system.classSkills must be a list of skill IDs");
    return;
  }
  const old = classSkills.filter((id) => renameSkill(id) !== id);
  if (old.length) error(packName, filename, `system.classSkills has old IDs: ${old.join(", ")}`);
}

function validateUniqueClassTags(packName, docs) {
  const tags = new Map();
  for (const { doc, filename } of docs) {
    const tag = doc.system?.tag;
    if (doc.type !== "class" || !isNonEmptyString(tag)) continue;
    if (tags.has(tag)) {
      error(packName, filename, `system.tag "${tag}" is also used by ${tags.get(tag)}`);
    } else {
      tags.set(tag, filename);
    }
  }
}

function validateUniqueIds(packName, docs) {
  const ids = new Map();
  for (const { doc, filename } of docs) {
    if (!isNonEmptyString(doc._id)) continue;
    const previous = ids.get(doc._id);
    if (previous) {
      error(packName, filename, `duplicate _id "${doc._id}" also used by ${previous}`);
    } else {
      ids.set(doc._id, filename);
    }
  }
}

function validateActions(
  packName,
  filename,
  actions,
  { technique = false, range, suppressedAbilityDamage = false } = {},
) {
  for (const [id, action] of recordEntries(actions)) {
    const prefix = `system.actions.${id}`;
    if (!validateRow(packName, filename, prefix, id, action)) continue;
    if (!ACTION_ID_RE.test(id)) error(packName, filename, `invalid action ID "${id}"`);
    if (ATTACK_TYPES.has(action.actionType) && action.ability?.critRange === undefined) {
      error(packName, filename, `${prefix} attack needs ability.critRange (20 if it has no other)`);
    }
    if (technique)
      validateTechniqueAction(packName, filename, prefix, action, range, suppressedAbilityDamage);
  }
}

function isMeleeTouchRange(range) {
  return (
    typeof range === "string" &&
    range
      .trim()
      .replace(/\s*\*$/, "")
      .toLowerCase() === "melee touch"
  );
}

function validateTechniqueAction(
  packName,
  filename,
  prefix,
  action,
  range,
  suppressedAbilityDamage,
) {
  const type = action.actionType;
  if (type === "msak" || type === "rsak") {
    error(
      packName,
      filename,
      `${prefix}.actionType "${type}" is a PF1e spell attack type; use mwak/rwak for techniques`,
    );
  }

  if (type === "mwak" || type === "rwak") {
    const attack = action.ability?.attack;
    const damage = action.ability?.damage;
    // Melee touch is keyed off the technique's `system.range` descriptor, not
    // the action's range.units (which is "touch" for both melee-touch chakra
    // techniques and physical "Melee attack" strikes).
    const meleeTouch = type === "mwak" && isMeleeTouchRange(range);
    if (attack !== "dex") {
      error(packName, filename, `${prefix} ${type} should use ability.attack="dex"`);
    }
    if (meleeTouch) {
      // Melee touch techniques don't add STR to damage (see #58).
      if (hasActionDamage(action) && damage) {
        error(packName, filename, `${prefix} melee touch with damage should use ability.damage=""`);
      }
    } else if (
      hasActionDamage(action) &&
      damage !== "str" &&
      damage !== "" && // an explicit empty ability.damage means "technique damage only, no Strength"
      !suppressedAbilityDamage
    ) {
      error(packName, filename, `${prefix} ${type} with damage should use ability.damage="str"`);
    }
  }
}

function hasActionDamage(action) {
  const parts = action.damage?.parts;
  return (
    Array.isArray(parts) &&
    parts.some((part) => {
      if (typeof part === "string") return part.trim() !== "";
      return isPlainObject(part) && String(part.formula ?? "").trim() !== "";
    })
  );
}

function validateChanges(packName, filename, changes) {
  for (const [id, change] of recordEntries(changes)) {
    const prefix = `system.changes.${id}`;
    if (!validateRow(packName, filename, prefix, id, change)) continue;
    if (!isNonEmptyString(change.target)) warn(packName, filename, `${prefix} missing target`);
    validateTarget(packName, filename, prefix, change.target);
    validateFormulaSkills(packName, filename, prefix, change.formula);
  }
}

/** Only techniques give their links an ID; PF1e v12 stores none. */
function validateLinks(packName, filename, links, { needIds }) {
  if (links === undefined) return;
  if (!isPlainObject(links)) {
    error(packName, filename, "system.links must be an object");
    return;
  }

  for (const key of ["prerequisites", "supplements", "children"]) {
    const value = links[key];
    if (value === undefined) continue;
    if (!Array.isArray(value)) {
      error(packName, filename, `system.links.${key} must be an array`);
      continue;
    }
    value.forEach((link, index) => {
      const prefix = `system.links.${key}[${index}]`;
      if (!isPlainObject(link)) {
        error(packName, filename, `${prefix} must be an object`);
        return;
      }
      if (needIds && !isNonEmptyString(link._id)) {
        error(packName, filename, `${prefix} missing _id`);
      }
      if (!isNonEmptyString(link.uuid)) error(packName, filename, `${prefix} missing uuid`);
    });
  }
}

function validateTechnique({ doc, filename, packName }) {
  const system = doc.system ?? {};

  if (!DISCIPLINES.has(system.discipline)) {
    error(packName, filename, `unknown discipline "${system.discipline ?? "<missing>"}"`);
  }
  if (!isIntegerInRange(system.rank, 1, 15))
    error(packName, filename, `rank must be an integer from 1 to 15`);
  if (!COMPLEXITIES.has(system.complexity))
    error(packName, filename, `unknown complexity "${system.complexity ?? "<missing>"}"`);
  if (!Number.isInteger(system.chakraCost) || system.chakraCost < 0)
    error(packName, filename, "chakraCost must be a non-negative integer");

  if (system.descriptors !== undefined && !Array.isArray(system.descriptors)) {
    error(packName, filename, "system.descriptors must be an array in source JSON");
  }

  if (system.automation !== undefined) {
    if (!isPlainObject(system.automation))
      error(packName, filename, "system.automation must be an object");
    else if (
      system.automation.targetMode !== undefined &&
      !AUTOMATION_TARGET_MODES.has(system.automation.targetMode)
    ) {
      error(packName, filename, `unknown automation.targetMode "${system.automation.targetMode}"`);
    }
  }

  validateEmpower(packName, filename, system.automation?.empower, system.compEmpower === true);
  validateDamageTransform(packName, filename, system.automation?.damageTransform);
  validateWeaponAttack(doc, filename, packName);
}

function validateDamageTransform(packName, filename, damageTransform) {
  if (damageTransform === undefined) return;
  if (!isPlainObject(damageTransform)) {
    error(packName, filename, "automation.damageTransform must be an object");
    return;
  }

  if (damageTransform.enabled !== undefined && typeof damageTransform.enabled !== "boolean") {
    error(packName, filename, "automation.damageTransform.enabled must be boolean");
  }

  if (
    damageTransform.multiplier !== undefined &&
    (!Number.isInteger(damageTransform.multiplier) || damageTransform.multiplier < 1)
  ) {
    error(packName, filename, "automation.damageTransform.multiplier must be an integer >= 1");
  }

  const damageType = String(damageTransform.damageType ?? "").trim();
  if (damageType && !DAMAGE_TYPES.has(damageType)) {
    error(packName, filename, `unknown automation.damageTransform.damageType "${damageType}"`);
  }
}

function validateWeaponAttack(doc, filename, packName) {
  const wa = doc.system?.weaponAttack;
  if (!wa) return;

  if (!isPlainObject(wa)) {
    error(packName, filename, "system.weaponAttack must be an object");
    return;
  }

  if (typeof wa.enabled !== "boolean")
    error(packName, filename, `weaponAttack.enabled must be a boolean`);

  if (wa.filter !== undefined && !WEAPON_ATTACK_FILTERS.has(wa.filter))
    error(packName, filename, `unsupported weaponAttack.filter "${wa.filter}"`);

  if (wa.damageMode !== undefined && !WEAPON_ATTACK_DAMAGE_MODES.has(wa.damageMode))
    error(packName, filename, `unsupported weaponAttack.damageMode "${wa.damageMode}"`);

  if (wa.charge !== undefined && typeof wa.charge !== "boolean")
    error(packName, filename, `weaponAttack.charge must be a boolean`);

  if (wa.iteratives !== undefined && typeof wa.iteratives !== "boolean")
    error(packName, filename, `weaponAttack.iteratives must be a boolean`);

  if (wa.suppressNaturalAttack !== undefined && typeof wa.suppressNaturalAttack !== "boolean")
    error(packName, filename, `weaponAttack.suppressNaturalAttack must be a boolean`);

  if (wa.suppressAbilityDamage !== undefined && typeof wa.suppressAbilityDamage !== "boolean")
    error(packName, filename, `weaponAttack.suppressAbilityDamage must be a boolean`);
}

function validateEmpower(packName, filename, empower, hasComponent) {
  if (empower === undefined) {
    if (hasComponent)
      warn(packName, filename, "compEmpower is set but automation.empower is absent");
    return;
  }
  if (!isPlainObject(empower)) {
    error(packName, filename, "system.automation.empower must be an object");
    return;
  }
  if (hasComponent && empower.enabled !== true) {
    warn(packName, filename, "compEmpower is set but automation.empower.enabled is not true");
  }
  if (empower.enabled !== true) return;

  const mode = String(empower.mode ?? "").trim();
  if (!EMPOWER_MODES.has(mode)) {
    error(packName, filename, `unsupported automation.empower.mode "${mode}"`);
  }
  if (!Number.isInteger(empower.costPerStep) || empower.costPerStep < 1) {
    error(packName, filename, "automation.empower.costPerStep must be a positive integer");
  }
  if (!isNonEmptyString(empower.formulaPerStep)) {
    error(packName, filename, "automation.empower.formulaPerStep must be a non-empty string");
  }
  if (empower.damageTypes !== undefined && !Array.isArray(empower.damageTypes)) {
    error(packName, filename, "automation.empower.damageTypes must be an array");
  }
  if (
    empower.performIncreaseEvery !== undefined &&
    (!Number.isInteger(empower.performIncreaseEvery) || empower.performIncreaseEvery < 0)
  ) {
    error(
      packName,
      filename,
      "automation.empower.performIncreaseEvery must be a non-negative integer",
    );
  }
  if (
    empower.performIncreaseAmount !== undefined &&
    (!Number.isInteger(empower.performIncreaseAmount) || empower.performIncreaseAmount < 0)
  ) {
    error(
      packName,
      filename,
      "automation.empower.performIncreaseAmount must be a non-negative integer",
    );
  }
}

function validateFeat({ doc, filename, packName }) {
  const subType = doc.system?.subType;
  if (!isNonEmptyString(subType)) warn(packName, filename, "system.subType is empty");
}

function validateBuff({ doc, filename, packName }) {
  const subType = doc.system?.subType;
  if (!isNonEmptyString(subType)) warn(packName, filename, "system.subType is empty");
  if (doc.system?.duration !== undefined && !isPlainObject(doc.system.duration)) {
    error(packName, filename, "system.duration must be an object when present");
  }
}

function validateOccupation(ctx) {
  const { doc, filename, packName } = ctx;
  const occupation = doc.flags?.["naruto-d20"]?.occupation;
  if (!isPlainObject(occupation)) {
    error(packName, filename, "missing flags.naruto-d20.occupation");
    return;
  }

  if (doc.type !== "feat") error(packName, filename, "occupation must be a feat item");
  if (doc.system?.subType !== "trait") {
    error(packName, filename, "occupation system.subType must be trait");
  }
  if (!isNonEmptyString(occupation.slug)) {
    error(packName, filename, "occupation.slug is required");
  }

  validateOccupationSkillOptions(packName, filename, occupation.fixedClassSkills, {
    path: "occupation.fixedClassSkills",
  });
  validateOccupationSkillOptions(packName, filename, occupation.classSkillOptions, {
    path: "occupation.classSkillOptions",
  });

  if (!Number.isInteger(occupation.skillSelectCount) || occupation.skillSelectCount < 0) {
    error(packName, filename, "occupation.skillSelectCount must be a non-negative integer");
  } else if (
    Array.isArray(occupation.classSkillOptions) &&
    occupation.skillSelectCount > occupation.classSkillOptions.length
  ) {
    error(packName, filename, "occupation.skillSelectCount exceeds classSkillOptions length");
  }

  validateStringArray(packName, filename, occupation.featOptions, "occupation.featOptions");
  validateStringArray(
    packName,
    filename,
    occupation.manualFeatOptions ?? [],
    "occupation.manualFeatOptions",
  );
  validateStringArray(
    packName,
    filename,
    occupation.techniqueOptions,
    "occupation.techniqueOptions",
  );

  if (typeof occupation.wealthBonus !== "number" || !Number.isFinite(occupation.wealthBonus)) {
    error(packName, filename, "occupation.wealthBonus must be a finite number");
  }
  if (
    typeof occupation.reputationBonus !== "number" ||
    !Number.isFinite(occupation.reputationBonus)
  ) {
    error(packName, filename, "occupation.reputationBonus must be a finite number");
  }

  validateOccupationReferences(packName, filename, occupation);
}

function validateOccupationSkillOptions(packName, filename, value, { path }) {
  if (!Array.isArray(value)) {
    error(packName, filename, `${path} must be an array`);
    return;
  }
  value.forEach((option, index) => {
    const prefix = `${path}[${index}]`;
    if (!isPlainObject(option)) {
      error(packName, filename, `${prefix} must be an object`);
      return;
    }
    if (!isNonEmptyString(option.key)) error(packName, filename, `${prefix}.key is required`);
    if (!isNonEmptyString(option.label)) error(packName, filename, `${prefix}.label is required`);
  });
}

function validateStringArray(packName, filename, value, path) {
  if (!Array.isArray(value)) {
    error(packName, filename, `${path} must be an array`);
    return false;
  }
  value.forEach((entry, index) => {
    if (!isNonEmptyString(entry)) error(packName, filename, `${path}[${index}] must be a string`);
  });
  return true;
}

function validateOccupationReferences(packName, filename, occupation) {
  const featNames = lookupNamesForPack("feats");
  const techniqueNames = lookupNamesForPack("techniques");

  for (const featName of expandOccupationFeatOptions(occupation.featOptions ?? [])) {
    if (!hasExactLookupName(featNames, featName)) {
      error(packName, filename, `occupation feat option not found: ${featName}`);
    }
  }

  for (const techniqueName of occupation.techniqueOptions ?? []) {
    if (!findFuzzyLookupName(techniqueNames, techniqueName)) {
      error(packName, filename, `occupation technique option not found: ${techniqueName}`);
    }
  }
}

function lookupNamesForPack(packName) {
  return (docsByPack.get(packName) ?? [])
    .map(({ doc }) => doc.name)
    .filter(isNonEmptyString)
    .map(normalizeLookupName);
}

function hasExactLookupName(names, value) {
  return names.includes(normalizeLookupName(value));
}

function findFuzzyLookupName(names, value) {
  const target = normalizeLookupName(value);
  if (!target) return false;
  return names.some(
    (candidate) => candidate === target || candidate.includes(target) || target.includes(candidate),
  );
}

function validateTrainingWeight(packName, filename, doc) {
  if (doc.system?.subType !== "gear") {
    error(packName, filename, `training weight items must use loot subtype "gear"`);
  }

  const flag = doc.flags?.["naruto-d20"]?.trainingWeightItem;
  if (!isPlainObject(flag)) {
    error(packName, filename, "missing flags.naruto-d20.trainingWeightItem");
    return;
  }

  if (!["wrist", "ankle"].includes(flag.slot)) {
    error(packName, filename, `trainingWeightItem.slot must be "wrist" or "ankle"`);
  }
  if (!isIntegerInRange(flag.type, 1, 8)) {
    error(packName, filename, "trainingWeightItem.type must be 1..8");
  }
  const row = TRAINING_WEIGHT_TABLE[flag.type];
  const weight = doc.system?.weight?.value ?? doc.system?.weight;
  if (typeof weight !== "number" || !Number.isFinite(weight)) {
    error(packName, filename, "training weight must define numeric system.weight.value");
  } else if (row && weight !== row.weight) {
    error(packName, filename, `training weight type ${flag.type} must weigh ${row.weight}`);
  }
  if (row && flag.rankPenalty !== row.rankPenalty) {
    error(
      packName,
      filename,
      `trainingWeightItem.rankPenalty for type ${flag.type} must be ${row.rankPenalty}`,
    );
  }
  if (row && flag.learnBonus !== row.learnBonus) {
    error(
      packName,
      filename,
      `trainingWeightItem.learnBonus for type ${flag.type} must be ${row.learnBonus}`,
    );
  }
}

const RANK_BUFF_NAMES = {
  JOURYOKU: "JOURYOKU (STRENGTH RANK)",
  KOUSOKU: "KOUSOKU (SPEED RANK)",
};

function resolveRankBuffName(techniqueName) {
  const match = String(techniqueName ?? "").match(/^[A-Z]+\s+(JOURYOKU|KOUSOKU)\b/i);
  if (!match) return null;
  return RANK_BUFF_NAMES[match[1].toUpperCase()] ?? null;
}

function validateAutomationBuffMatches() {
  const techniques = docsByPack.get("techniques") ?? [];
  const buffs = docsByPack.get("technique-buffs") ?? [];
  const buffNames = new Set(buffs.map(({ doc }) => doc.name).filter(isNonEmptyString));

  for (const { doc, filename, packName } of techniques) {
    if (doc.system?.automation?.enabled !== true) continue;
    if (buffNames.has(doc.name)) continue;
    const hasVariant = Array.from(buffNames).some((name) => name.startsWith(`${doc.name} (`));
    if (hasVariant) continue;
    const rankBuff = resolveRankBuffName(doc.name);
    if (rankBuff && buffNames.has(rankBuff)) continue;
    warn(packName, filename, `automation.enabled is true but no matching buff source was found`);
  }
}

function printSummary() {
  const errors = issues.filter((i) => i.severity === "error");
  const warnings = issues.filter((i) => i.severity === "warning");

  for (const issue of issues) {
    const label = issue.severity.toUpperCase();
    console.log(`${label} ${issue.pack}/${issue.file}: ${issue.message}`);
  }

  console.log("");
  for (const { name } of PACKS) {
    const docs = docsByPack.get(name) ?? [];
    const folders = foldersByPack.get(name) ?? [];
    console.log(
      `${name}: ${docs.length} document(s) scanned, ${folders.length} folder document(s) skipped`,
    );
  }
  console.log(`Errors: ${errors.length}`);
  console.log(`Warnings: ${warnings.length}`);
}

export function validateCompendia({
  root = DEFAULT_ROOT,
  sourceRoot = null,
  strictWarnings = false,
  print = false,
} = {}) {
  activeRoot = resolve(root);
  activeSourceRoot = sourceRoot ? resolve(sourceRoot) : join(activeRoot, "packs/_source");
  issues.length = 0;
  docsByPack.clear();
  foldersByPack.clear();

  for (const pack of PACKS) {
    const docs = readPack(pack);
    validateUniqueIds(pack.name, docs);
    validateUniqueClassTags(pack.name, docs);
    for (const ctx of docs) {
      validateCommon(ctx);
      if (pack.name === "techniques") validateTechnique(ctx);
      if (pack.name === "feats") validateFeat(ctx);
      if (pack.name === "technique-buffs") validateBuff(ctx);
      if (pack.name === "occupations" || pack.name === "occupations-community")
        validateOccupation(ctx);
      if (ctx.doc.flags?.["naruto-d20"]?.trainingWeightItem)
        validateTrainingWeight(pack.name, ctx.filename, ctx.doc);
    }
  }

  validateAutomationBuffMatches();
  if (print) printSummary();

  const errorCount = issues.filter((i) => i.severity === "error").length;
  const warningCount = issues.filter((i) => i.severity === "warning").length;

  return {
    issues: issues.map((i) => ({ ...i })),
    errorCount,
    warningCount,
    failed: errorCount > 0 || (strictWarnings && warningCount > 0),
    counts: PACKS.map(({ name }) => ({
      name,
      documents: docsByPack.get(name)?.length ?? 0,
      folders: foldersByPack.get(name)?.length ?? 0,
    })),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const result = validateCompendia({
    strictWarnings: process.argv.includes("--strict-warnings"),
    print: true,
  });
  if (result.failed) process.exit(1);
}
