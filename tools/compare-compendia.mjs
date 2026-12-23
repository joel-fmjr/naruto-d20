/**
 * Compare the compendium source in the working tree with a previous commit.
 *
 * A document saved by the same PF1e version in both is compared in full. One that
 * PF1e has converted in between is checked only on: name, type, folder, image,
 * module flags, descriptions, UUIDs, changes, notes, script calls, class skills,
 * action names, types, damage and criticals, technique action IDs, weapon
 * category, energy resistance, speeds and skill ranks. Everything else that a
 * conversion alters has to be reviewed by other means.
 *
 * Usage:
 *   node tools/compare-compendia.mjs [revision]   (default: HEAD)
 */

import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

import { ATTACK_TYPES } from "../scripts/core/pf1-workarounds.mjs";
import { renameSkill, renameTarget, TARGET_RENAMES } from "../scripts/dev/v11-ids.mjs";

const MODULE_ID = "naruto-d20";
const SOURCE_DIR = "packs/_source";
const COMPENDIUM_UUID =
  /Compendium\.([\w-]+\.[\w-]+)\.(?:[A-Z][A-Za-z]+\.)?([A-Za-z0-9]{16})(?![A-Za-z0-9])/g;

/**
 * @param {object[]} before - Documents of one pack before the conversion.
 * @param {object[]} after - The same pack now.
 * @returns {string[]} One line per unexpected difference.
 */
export function compareCompendia(before, after) {
  return compareDocuments(before, after, "");
}

function compareDocuments(before, after, prefix, { isExpectedExtra = () => false } = {}) {
  const found = [];
  const current = new Map(after.map((doc) => [doc._id, doc]));
  const known = new Set(before.map((doc) => doc._id));
  for (const doc of before) {
    const label = `${prefix}${doc.name} [${doc._id}]`;
    const now = current.get(doc._id);
    if (!now) found.push(`${label}: missing`);
    else {
      const lines = compareDocument(doc, now);
      if (doc.items || now.items) lines.push(...compareActorContents(doc, now));
      found.push(...lines.map((line) => `${label}: ${line}`));
    }
  }
  for (const doc of after) {
    if (known.has(doc._id) || isExpectedExtra(doc)) continue;
    found.push(`${prefix}${doc.name} [${doc._id}]: new document`);
  }
  return found;
}

/** Compare what both versions keep on a document itself, without its embedded items. */
export function compareDocument(before, after) {
  const found = [];
  const check = (label, was, is) => {
    if (!isDeepStrictEqual(was, is)) found.push(`${label}: ${show(was)} → ${show(is)}`);
  };

  for (const field of ["_key", "name", "type", "folder", "img"]) {
    check(field, before[field] ?? null, after[field] ?? null);
  }
  check("module flags", before.flags?.[MODULE_ID] ?? {}, after.flags?.[MODULE_ID] ?? {});

  const old = before.system ?? {};
  const now = after.system ?? {};
  for (const key of ["value", "summary", "instructions", "unidentified"]) {
    check(
      `description.${key}`,
      cleanHtml(old.description?.[key]),
      cleanHtml(now.description?.[key]),
    );
  }
  // A changed description already reports the UUIDs written in it.
  if (!found.some((line) => line.startsWith("description"))) {
    check("UUIDs", citedUuids(before), citedUuids(after));
  }

  check("changes", rows(old.changes).map(toOldChange), rows(now.changes).map(toChange));
  check("contextNotes", rows(old.contextNotes).map(toOldNote), rows(now.contextNotes).map(toNote));
  check("scriptCalls", rows(old.scriptCalls).map(toScript), rows(now.scriptCalls).map(toScript));
  check(
    "classSkills",
    skillIds(old.classSkills).map(renameSkill).sort(),
    skillIds(now.classSkills).sort(),
  );

  check(
    "energy resistance",
    energyResistance(old.traits?.eres),
    energyResistance(now.traits?.eres),
  );

  const version = (doc) => doc._stats?.systemVersion;
  const sameVersion = Boolean(version(before)) && version(before) === version(after);
  if (before.type === "weapon" && !sameVersion) {
    // v11 filled a missing category with "simple"; v12 uses "misc".
    check("weapon category", old.subType ?? "simple", now.subType);
  }

  const actionIds = (system) => rows(system.actions).map((row) => row._id);
  const ownsIds = before.type === `${MODULE_ID}.technique`;
  if (ownsIds && !isDeepStrictEqual(actionIds(old), actionIds(now))) {
    check("action IDs", actionIds(old), actionIds(now));
  } else {
    check(
      "actions",
      rows(old.actions).map((row) => toAction(row, isV12(before))),
      rows(now.actions).map((row) => toAction(row, isV12(after))),
    );
  }

  if (sameVersion) {
    // Its text and rows are already reported above, in a more readable form.
    const reported = found.map((line) => line.split(/[.:]/)[0]);
    for (const key of new Set([...Object.keys(old), ...Object.keys(now)])) {
      if (!reported.includes(key)) check(`system.${key}`, old[key], now[key]);
    }
  }

  return found;
}

/** PF1e v12 moves an actor's skills and speeds into items; look for them there. */
function compareActorContents(before, after) {
  const found = [];
  const known = new Set((before.items ?? []).map((item) => item._id));
  const added = (after.items ?? []).filter((item) => !known.has(item._id));

  const speeds = added.flatMap((item) => rows(item.system?.changes));
  for (const [key, speed] of Object.entries(before.system?.attributes?.speed ?? {})) {
    if (!speed?.base) continue;
    const change = speeds.find((row) => row.target === `${key}Speed` && row.operator === "set");
    if (Number(change?.formula) !== speed.base) {
      found.push(`speed.${key}: ${speed.base} → ${show(change?.formula)}`);
    }
  }

  const skills = new Map(
    added
      .filter((item) => item.type === "skill")
      .map(({ system: s }) => [[s.grouping, s.identifier].filter(Boolean).join("."), s]),
  );
  for (const [id, skill] of Object.entries(before.system?.skills ?? {})) {
    const rank = skills.get(renameSkill(id))?.rank;
    if (skill?.rank && rank !== skill.rank) {
      found.push(`skill ${id} rank: ${skill.rank} → ${show(rank)}`);
    }
  }

  const isMovement = (item) => {
    const changes = rows(item.system?.changes);
    return (
      changes.length > 0 &&
      changes.every((row) => /^(\w+Speed|flyManeuverability)$/.test(row.target))
    );
  };
  const isExpectedExtra = (item) => item.type === "skill" || isMovement(item);
  return [
    ...found,
    ...compareDocuments(before.items ?? [], after.items ?? [], "", { isExpectedExtra }),
  ];
}

/** Rows of a list or record, in the order PF1e shows them. */
export function rows(collection) {
  return Object.values(collection ?? {}).toSorted((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
}

/**
 * Foundry trims HTML on save, writes apostrophes as they are, escapes a lone `<`
 * and closes empty tags its own way.
 */
export function cleanHtml(html) {
  return (html ?? "")
    .replace(/&#(?:39|x27);/gi, "'")
    .replaceAll("&lt;", "<")
    .replace(/<(br|hr|img)\b([^>]*?)\s*\/?>/gi, "<$1$2>")
    .trim();
}

/** v11 kept free text; v12 has a list, where text without an amount gets a zero. */
export function energyResistance(eres) {
  if (!eres) return [];
  if (!Array.isArray(eres)) {
    const entries = (eres.value ?? []).map((entry) =>
      entry?.types
        ? { formula: String(entry.amount), text: entry.types.filter(Boolean).join(", ") }
        : entry,
    );
    return [...entries, eres.custom].filter(Boolean);
  }
  return eres.map(({ formula, types }) => {
    const text = (types ?? []).join(", ");
    return formula === "0" ? text : { formula, text };
  });
}

// Only what a row does. IDs change, PF1e leaves default values out, and v12
// never stores a change's `flavor`.
const toChange = (row) => ({
  formula: String(row.formula ?? ""),
  // These did nothing in either version. The validator keeps them out of our packs.
  target: TARGET_RENAMES[row.target] ?? row.target ?? "",
  type: row.type || "untyped",
  operator: row.operator || "add",
  priority: row.priority || 0,
});
const toOldChange = (row) => toChange({ ...row, target: renameTarget(row.target) });
const toNote = (row) => ({ text: row.text ?? "", target: row.target ?? "" });
const toOldNote = (row) => toNote({ ...row, target: renameTarget(row.target) });
const toScript = (row) => ({
  name: row.name ?? "",
  type: row.type || "script",
  category: row.category ?? "",
  value: row.value ?? "",
  hidden: row.hidden ?? false,
});
const isV12 = (doc) => parseInt(doc._stats?.systemVersion) >= 12;
const toAction = (row, v12) => ({
  name: row.name ?? "",
  actionType: row.actionType || "other",
  critical: ATTACK_TYPES.has(row.actionType) ? toCritical(row.ability, v12) : null,
  damage: ["parts", "critParts", "nonCritParts"].map((key) =>
    rows(row.damage?.[key]).map((part) => ({
      formula: part.formula ?? "",
      types: [...(part.types ?? [])].sort(),
    })),
  ),
});

/** A missing threat range meant 20 in v11 and means "cannot crit" in v12. */
function toCritical(ability, v12) {
  const { critRange = v12 ? null : 20, critMult } = ability ?? {};
  return critRange ? `${critRange}/${critMult ?? 2}` : "none";
}

/** v11 stored `{ acr: true }`; v12 stores a list. */
function skillIds(classSkills) {
  if (Array.isArray(classSkills)) return [...classSkills];
  return Object.keys(classSkills ?? {}).filter((id) => classSkills[id]);
}

/** Every compendium UUID in a document, without the optional document type. */
function citedUuids(document) {
  // Embedded items are compared on their own.
  const text = JSON.stringify({ ...document, _stats: null, items: null });
  return [...text.matchAll(COMPENDIUM_UUID)].map(([, pack, id]) => `${pack}.${id}`).sort();
}

export function show(value) {
  const text = JSON.stringify(value) ?? "nothing";
  return text.length > 300 ? `${text.slice(0, 300)}…` : text;
}

function readRevision(root, revision) {
  const git = (args, input) => execFileSync("git", args, { cwd: root, input, maxBuffer: 2 ** 30 });
  const paths = git(["ls-tree", "-r", "-z", "--name-only", revision, "--", SOURCE_DIR])
    .toString()
    .split("\0")
    .filter((path) => path.endsWith(".json"));

  // One process for all files. Each answer is "<hash> blob <size>\n<content>\n".
  const output = git(["cat-file", "--batch"], paths.map((p) => `${revision}:${p}\n`).join(""));
  const packs = new Map();
  let offset = 0;
  for (const path of paths) {
    const start = output.indexOf("\n", offset) + 1;
    const size = Number(output.toString("utf8", offset, start).trim().split(" ").at(-1));
    addTo(packs, path.split("/").at(-2), JSON.parse(output.toString("utf8", start, start + size)));
    offset = start + size + 1;
  }
  return packs;
}

function readWorkingTree(root) {
  const packs = new Map();
  const source = join(root, SOURCE_DIR);
  for (const pack of readdirSync(source)) {
    for (const file of readdirSync(join(source, pack))) {
      if (!file.endsWith(".json")) continue;
      addTo(packs, pack, JSON.parse(readFileSync(join(source, pack, file), "utf8")));
    }
  }
  return packs;
}

function addTo(packs, name, doc) {
  if (!packs.has(name)) packs.set(name, []);
  packs.get(name).push(doc);
}

function main() {
  const revision = process.argv[2] ?? "HEAD";
  const root = resolve(import.meta.dirname, "..");
  const before = readRevision(root, revision);
  const after = readWorkingTree(root);
  let total = 0;
  for (const pack of new Set([...before.keys(), ...after.keys()])) {
    const found = compareCompendia(before.get(pack) ?? [], after.get(pack) ?? []);
    total += found.length;
    console.log(
      `${pack}: ${before.get(pack)?.length ?? 0} → ${after.get(pack)?.length ?? 0} documents, ` +
        `${found.length} unexpected difference(s)`,
    );
    for (const line of found) console.log(`  ${line}`);
  }
  if (total) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
