/**
 * Compare a world in PF1e v11's format with its copy after the migration to v12.
 *
 * Reads both databases and lists every difference in actors, items, tokens and
 * effects, item actions included. A difference that PF1e's or this module's
 * conversion explains is only counted, with its reason. `NOT_CHECKED` lists
 * what it leaves out.
 *
 * Close both worlds first. The tool works on temporary copies of the databases,
 * because LevelDB writes to a folder as soon as it opens it.
 *
 * Usage:
 *   node tools/compare-worlds.mjs <v13 world folder> <v14 world folder> [--explain]
 *
 * `--explain` also lists the explained differences by field.
 */

import {
  constants,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

import { renameSkill } from "../scripts/dev/v11-ids.mjs";
import { cleanHtml, compareDocument, energyResistance, rows, show } from "./compare-compendia.mjs";

const TECHNIQUE = "naruto-d20.technique";

/** Collections whose content is compared, not only counted. */
const ACTORS = "actors";
const DELTAS = "scenes.tokens.delta";
const isItem = (collection) => /(^|\.)items$/.test(collection);
const isEffect = (collection) => collection.endsWith("effects");

/** Printed with the result, so that a clean one does not promise too much. */
const NOT_CHECKED = [
  "world compendiums",
  "settings and explored fog of war",
  "scenes, walls, lights, sounds, playlists, macros, tables, cards and chat: only that each one is there under the same name",
  "tokens: only name, actor, link, visibility, disposition and what they change on their actor",
];

/** Collections Foundry 14 creates or rewrites by itself. */
const IGNORED = new Set(["settings", "fog"]);
const NEW_IN_V14 = new Set(["scenes.levels", "scenes.regions"]);

/** What v12 assumes for a value it does not store. */
const V12_DEFAULTS = {
  "system.equipped": true,
  "system.carried": true,
  "system.identified": true,
  "system.held": "1h",
  "system.hands": 1,
  "system.size": "med",
  "system.abilityType": "na",
  "system.sellMultiplier": 0.5,
  "system.speeds.flyManeuverability": "average",
  "system.details.carryCapacity.multiplier.base": 1,
  "system.traits.senses.ll.multiplier.bright": 2,
  "system.traits.senses.ll.multiplier.dim": 2,
};

/** Values v12 writes where v11 had none. */
const WRITTEN_DEFAULTS = {
  "system.price.unit": "gp",
  "system.unidentified.price.unit": "gp",
  // Techniques: the same initial value in our v11 and v12 models.
  "system.activation": "standard",
};

/** Where a single value went: [old path, new path]. */
const MOVED = [
  ["system.price", "system.price.base"],
  ["system.unidentified.price", "system.unidentified.price.base"],
  ["system.uses.autoDeductChargesCost", "system.uses.cost"],
  ["system.spellbook", "system.profile"],
];

/** Parts of `system` that `compareDocument` or a check of their own covers. */
const COVERED =
  /^system\.(_pending|sources|description|changes|contextNotes|scriptCalls|classSkills|actions|skills|attackNotes|effectNotes|notes|properties|baseTypes|changeFlags|flags|traits\.(eres|dr)|attributes\.speed|attributes\.spells|htmlFields|links\.(classAssociations|supplements))(\.|$)/;

/** Numbers v12 reads as something else when they are missing, so a lost zero matters. */
const ZERO_MATTERS = /^system\.(quantity|abilities\.\w+\.value)$/;

/** The same as `V12_DEFAULTS`, for an item's action. */
const V12_ACTION_DEFAULTS = {
  "activation.cost": 1,
  "naturalAttack.primary": true,
  "naturalAttack.secondary.damageMult": 0.5,
  "powerAttack.critMultiplier": 1,
  "powerAttack.damageBonus": 2,
};

/** Parts of an action that `compareDocument` covers. */
const COVERED_ACTION = /^(_id|sort|name|actionType|damage|ability\.crit(Range|Mult))(\.|$)/;

/** Values that v12 drops without losing anything. `on` is an item type or a collection. */
const EXPLAINED = [
  {
    on: "spell",
    path: /^system\.(activation|area|duration|range|save|sr|target)\b/,
    reason: "pre-v10 spell field, already unused in v11",
  },
  {
    on: "class",
    path: /^system\.savingThrows\.\w+\.custom$/,
    reason: "formula of a save that is not custom",
    when: ({ path, system }) => system.savingThrows[path.split(".")[2]].value !== "custom",
  },
  {
    on: "class",
    path: /^system\.casting\./,
    reason: "casting of a class without a casting type",
    when: ({ system }) => !system.casting.type,
  },
  {
    on: "buff",
    path: /^system\.duration\.start$/,
    reason: "start of a buff that is off, has no duration or keeps it on its effect",
    when: ({ system, doc }) => !system.active || !system.duration.value || doc.effects?.length > 0,
  },
  {
    path: /^system\.uses\.max$/,
    reason: "computed by PF1e",
    when: ({ system, now }) =>
      isEmpty(system.uses.maxFormula) || system.uses.maxFormula === now.uses?.maxFormula,
  },
  {
    path: /^system\.uses\.(max|maxFormula|value)$/,
    reason: "uses of an item without a recharge period",
    when: ({ system }) => !system.uses.per || system.uses.per === "round",
  },
  { on: ACTORS, path: /^system\.attributes\.hp\.(max|value)$/, reason: "computed by PF1e" },
  { on: ACTORS, path: /^system\.attributes\.cr\./, reason: "not a PF1e field" },
  { on: ACTORS, path: /^system\.traits\.(creatureTypes|important)$/, reason: "not a PF1e field" },
];

/** Actor values PF1e v12 moves to a "bonus" item as a change: [path, target]. */
const BONUSES = [
  ["system.attributes.naturalAC", "nac"],
  ["system.attributes.sr.formula", "spellResist"],
  ["system.details.bonusFeatFormula", "bonusFeats"],
  ["system.details.bonusSkillRankFormula", "bonusSkillRanks"],
  ["system.details.carryCapacity.bonus.user", "carryStr"],
];
const BONUS_NOTES = ["acNotes", "saveNotes", "cmdNotes", "srNotes"].map(
  (key) => `system.attributes.${key}`,
);

/**
 * @param {Record<string, object>} before - Every document of the v11 world by database key.
 * @param {Record<string, object>} after - The same for the migrated world.
 * @returns {{ counts: Map<string, [number, number]>, explained: Map<string, number>, unexpected: string[] }}
 */
export function compareWorlds(before, after) {
  const counts = new Map();
  const explained = new Map();
  const unexpected = [];
  const explain = (reason, path) => {
    const line = `${reason}: ${path}`;
    explained.set(line, (explained.get(line) ?? 0) + 1);
  };

  for (const [side, docs] of [before, after].entries()) {
    for (const [key, doc] of Object.entries(docs)) {
      const { collection } = parseKey(key);
      if (IGNORED.has(collection)) continue;
      const type = doc.type && (collection === ACTORS || isItem(collection)) ? `: ${doc.type}` : "";
      const entry = counts.get(collection + type) ?? [0, 0];
      entry[side]++;
      counts.set(collection + type, entry);
    }
  }

  for (const [key, was] of Object.entries(before)) {
    const { collection } = parseKey(key);
    if (IGNORED.has(collection)) continue;
    const label = describe(before, key);
    const is = after[key];
    const report = (line) => unexpected.push(`${label}: ${line}`);
    if (!is) {
      report("missing");
      continue;
    }
    if (Object.keys(is.system?._pending ?? {}).length) report("not converted by the migration");

    const context = { before, after, key, collection, was, is, report, explain };
    if (isEffect(collection)) compareEffect(context);
    else if (isItem(collection)) compareItem(context);
    else if (collection === ACTORS || collection === DELTAS) compareActor(context);
    else compareOther(context);
  }

  for (const [key, is] of Object.entries(after)) {
    const { collection } = parseKey(key);
    if (key in before || IGNORED.has(collection) || NEW_IN_V14.has(collection)) continue;
    const reason = createdBecause(after, key, is);
    if (reason) explain(reason, collection);
    else unexpected.push(`${describe(after, key)}: new document`);
  }
  return { counts, explained, unexpected };
}

/* -------------------------------------------- */
/*  Documents                                   */
/* -------------------------------------------- */

function compareItem(context) {
  const { was, is, report, explain } = context;
  // An inherited item that was deleted from an unlinked token.
  if (was._tombstone || is._tombstone) {
    if (was._tombstone !== is._tombstone) report("deleted on one side only");
    return;
  }
  // v11 kept firearm ammunition as loot.
  const becameAmmo = was.type === "loot" && was.system.subType === "ammo" && is.type === "ammo";
  if (becameAmmo) explain("loot that v12 has a type for", "type");
  const old = becameAmmo ? { ...was, type: "ammo" } : was;
  for (const line of compareDocument(old, is)) report(line);

  compareLists(context);
  compareActions(context);
  const skip = (path) => becameAmmo && /^system\.(subType|extraType)$/.test(path);
  compareFields({ ...context, skip });
}

function compareActor(context) {
  const { collection, was, is, report } = context;
  if (collection === ACTORS) {
    for (const line of compareDocument(was, is)) report(line);
    compareText(
      context,
      ["biography", "notes"].map((key) => `system.details.${key}.value`),
    );
  } else {
    const flags = (doc) => doc.flags?.["naruto-d20"] ?? {};
    if (!isDeepStrictEqual(flags(was), flags(is))) {
      report(`module flags: ${show(flags(was))} → ${show(flags(is))}`);
    }
    const base = baseActor(context.after, context.key);
    const [from, to, inherited] = [was, is, base].map((doc) =>
      energyResistance(doc?.system?.traits?.eres),
    );
    if (!from.length && to.length && isDeepStrictEqual(to, inherited))
      context.explain("copied from the base actor", "system.traits.eres");
    else if (!isDeepStrictEqual(from, to)) report(`energy resistance: ${show(from)} → ${show(to)}`);
  }
  compareExtractedItems(context);
  compareFields({
    ...context,
    skip: (path) =>
      BONUSES.some(([from]) => from === path) ||
      BONUS_NOTES.includes(path) ||
      /^system\.details\.(biography|notes)\.value$/.test(path),
  });
}

function compareEffect({ was, is, report }) {
  const check = (label, from, to) => {
    if (!isDeepStrictEqual(from, to)) report(`${label}: ${show(from)} → ${show(to)}`);
  };
  check("name", was.name ?? null, is.name ?? null);
  check("disabled", was.disabled ?? false, is.disabled ?? false);
  check("statuses", [...(was.statuses ?? [])].sort(), [...(is.statuses ?? [])].sort());
  check("module flags", was.flags?.["naruto-d20"] ?? {}, is.flags?.["naruto-d20"] ?? {});
  const { duration = {} } = was;
  const { seconds } = duration;
  const now = is.duration?.units === "seconds" ? is.duration.value : is.duration?.seconds;
  check("seconds", seconds ?? null, now ?? null);
  for (const unit of ["rounds", "turns"]) {
    if (!seconds && duration[unit]) {
      const { units, value } = is.duration ?? {};
      check(unit, duration[unit], units === unit ? value : (is.duration?.[unit] ?? null));
    }
  }
  const changes = (doc) =>
    (doc.system?.changes ?? doc.changes ?? []).map(({ key, value }) => [key, String(value)]);
  check("changes", changes(was), changes(is));
  for (const [from, to] of [
    ["startTime", "time"],
    ["startRound", "round"],
    ["startTurn", "turn"],
  ]) {
    if (duration[from]) check(from, duration[from], is.start?.[to] ?? null);
  }
}

/** Documents of which only the listed values are compared. */
function compareOther({ collection, was, is, report }) {
  const fields = ["name"];
  if (collection === "scenes.tokens") fields.push("actorId", "actorLink", "hidden", "disposition");
  for (const field of fields) {
    if ((was[field] || null) !== (is[field] || null))
      report(`${field}: ${show(was[field])} → ${show(is[field])}`);
  }
  if (
    collection === "journal.pages" &&
    cleanHtml(was.text?.content) !== cleanHtml(is.text?.content)
  )
    report(`text: ${show(was.text?.content)} → ${show(is.text?.content)}`);
}

/** Compare every value of an item's actions that `compareDocument` does not cover. */
function compareActions({ was, is, report, explain }) {
  const [old, now] = [rows(was.system?.actions), rows(is.system?.actions)];
  // A missing or new action is already reported.
  if (old.length !== now.length) return;
  for (const [i, action] of old.entries()) {
    const [from, to] = [flatten(toV12Action(action)), flatten(toV12Action(now[i]))];
    for (const path of [...new Set([...from.keys(), ...to.keys()])].sort()) {
      const [a, b] = [from.get(path), to.get(path)];
      if (COVERED_ACTION.test(path) || isDeepStrictEqual(a, b)) continue;
      const place = `actions.${path}`;
      if (b === undefined && a === V12_ACTION_DEFAULTS[path]) {
        explain("default v12 does not store", place);
      } else if (path === "activation.unchained.type" && a === undefined && b === "nonaction") {
        explain("default v12 writes", place);
      } else if (path === "activation.unchained.cost" && a === 0 && b === 1) {
        explain("unchained action cost, at least 1 in v12", place);
      } else if (typeof a === "string" && typeof b === "number" && a && Number(a) === b) {
        explain("text that became a number", place);
      } else if (!isEmpty(a) || !isEmpty(b)) {
        report(`action ${show(action.name)} ${path}: ${show(a)} → ${show(b)}`);
      }
    }
  }
}

/** An action with v12's field names, whichever version wrote it. */
function toV12Action({ measureTemplate, conditionals, ...action }) {
  const { autoDeductChargesCost, ...uses } = action.uses ?? {};
  const { customColor, customTexture, ...template } = {
    ...(action.areaTemplate ?? measureTemplate),
  };
  const shapes = { ray: "line", rect: "rectangle" };
  return {
    ...action,
    uses: { ...uses, cost: uses.cost ?? autoDeductChargesCost },
    areaTemplate: {
      ...template,
      type: shapes[template.type] ?? template.type,
      color: template.color || customColor,
      texture: template.texture || customTexture,
    },
    conditionals: rows(conditionals).map(({ modifiers, ...conditional }) => [
      withoutEmpty(conditional),
      rows(modifiers).map(withoutEmpty),
    ]),
  };
}

function withoutEmpty(row) {
  return Object.fromEntries(
    Object.entries(row).filter(([key, value]) => key !== "_id" && !isEmpty(value)),
  );
}

/** Text whose HTML Foundry may write differently. */
function compareText({ was, is, report }, paths) {
  for (const path of paths) {
    const [from, to] = [get(was, path), get(is, path)];
    if (cleanHtml(from) !== cleanHtml(to)) report(`${path}: ${show(from)} → ${show(to)}`);
  }
}

/** Collections of an item that v12 stores in another shape. */
function compareLists({ was: { system: old }, is: { system: now }, report }) {
  const check = (label, from, to) => {
    if (!isDeepStrictEqual(from, to)) report(`${label}: ${show(from)} → ${show(to)}`);
  };
  const names = (value) => {
    if (Array.isArray(value)) return [...value].sort();
    return Object.keys(value ?? {})
      .filter((key) => value[key])
      .sort();
  };
  check("properties", names(old.properties), names(now.properties));
  check("changeFlags", names(old.changeFlags), names(now.changeFlags));
  check("flags.boolean", names(old.flags?.boolean), names(now.flags?.boolean));

  // Our model moved `weaponAttack` from here to the technique itself.
  const dictionary = { ...old.flags?.dictionary };
  delete dictionary.weaponAttack;
  check("flags.dictionary", dictionary, now.flags?.dictionary ?? {});

  const texts = (type) => [
    ...(old[`${type}Notes`] ?? []),
    ...rows(old.notes)
      .filter((n) => n.type === type)
      .map((n) => n.text),
  ];
  for (const [from, to] of [
    ["attack", "footer"],
    ["effect", "effect"],
  ]) {
    check(
      `${from} notes`,
      texts(from),
      rows(now.notes)
        .filter((n) => n.type === to)
        .map((n) => n.text),
    );
  }

  // v12 has no `date` for a source.
  const sources = (system) =>
    (system.sources ?? []).map(({ date: _date, ...source }) =>
      Object.fromEntries(Object.entries(source).filter(([, value]) => !isEmpty(value))),
    );
  check("sources", sources(old), sources(now));

  const links = (system, ...keys) =>
    keys
      .flatMap((key) =>
        rows(system.links?.[key]).map(({ uuid, level }) => `${uuid} ${level ?? ""}`),
      )
      .sort();
  check(
    "granted items",
    links(old, "classAssociations", "supplements"),
    links(now, "classAssociations", "supplements"),
  );
}

/* -------------------------------------------- */
/*  Actor values that became items              */
/* -------------------------------------------- */

/** Look for skills, speeds and bonuses on the actor's items, inherited ones included. */
function compareExtractedItems({ after, key, collection, was, report }) {
  const items = itemsOf(after, key, collection);
  const old = was.system ?? {};

  const skills = new Map();
  for (const item of items) {
    if (item.type !== "skill") continue;
    const { grouping, identifier } = item.system;
    skills.set([grouping, identifier].filter(Boolean).join("."), item);
  }
  const checkSkill = (id, skill) => {
    const item = skills.get(renameSkill(id));
    const { rank = 0, name, ability } = skill ?? {};
    if (rank && item?.system.rank !== rank)
      return report(`skill ${id} rank: ${rank} → ${show(item?.system.rank)}`);
    // PF1e's own skills have no name in v11, and v12 lists them without an item.
    if (!name) return;
    if (!item) return report(`skill ${id} (${name}): missing`);
    if (item.name !== name) report(`skill ${id} name: ${show(name)} → ${show(item.name)}`);
    if (ability && item.system.ability !== ability)
      report(`skill ${id} ability: ${ability} → ${show(item.system.ability)}`);
  };
  for (const [id, skill] of Object.entries(old.skills ?? {})) {
    checkSkill(id, skill);
    for (const [sub, data] of Object.entries(skill?.subSkills ?? {}))
      checkSkill(`${id}.${sub}`, data);
  }

  const changes = items.flatMap((item) => rows(item.system?.changes));
  const race = items.find((item) => item.type === "race")?.system.speeds ?? {};
  for (const [mode, speed] of Object.entries(old.attributes?.speed ?? {})) {
    if (!speed?.base || Number(race[mode]) === Number(speed.base)) continue;
    const change = changes.find((c) => c.target === `${mode}Speed` && c.operator === "set");
    if (Number(change?.formula) !== Number(speed.base)) {
      report(`speed.${mode}: ${speed.base} → ${show(change?.formula)}`);
    }
  }

  for (const [path, target] of BONUSES) {
    const value = get(was, path);
    if (isEmpty(value) || value === "0") continue;
    if (changes.some((c) => c.target === target && String(c.formula) === String(value))) continue;
    report(`${path}: ${show(value)} → nothing`);
  }
  const notes = items.flatMap((item) =>
    rows(item.system?.contextNotes).map((n) => cleanHtml(n.text)),
  );
  for (const path of BONUS_NOTES) {
    const value = get(was, path);
    if (value && !notes.some((text) => text.includes(cleanHtml(value)))) {
      report(`${path}: ${show(value)} → nothing`);
    }
  }

  for (const [id, book] of Object.entries(old.attributes?.spells?.spellbooks ?? {})) {
    if (book?.inUse && !items.some((item) => item.type === "spellcasting")) {
      report(`spellbook ${id}: no spellcasting item`);
    }
  }

  const reductions = (dr) =>
    (Array.isArray(dr) ? dr : (dr?.value ?? []))
      .map((d) => [d.formula ?? d.amount, ...(d.types ?? []).filter(Boolean)].join("/"))
      .concat(dr?.custom || [])
      .sort();
  if (old.traits?.dr) {
    const [from, to] = [old.traits.dr, after[key].system?.traits?.dr].map(reductions);
    if (!isDeepStrictEqual(from, to)) report(`damage reduction: ${show(from)} → ${show(to)}`);
  }
}

/** The items an actor has; for an unlinked token, its own over its base actor's. */
function itemsOf(docs, key, collection) {
  const { ids } = parseKey(key);
  const collect = (prefix, doc) =>
    (doc?.items ?? []).map((id) => docs[`${prefix}.${id}`]).filter(Boolean);
  if (collection === ACTORS) return collect(`!actors.items!${ids[0]}`, docs[key]);
  const base = baseActor(docs, key);
  const items = new Map(
    collect(`!actors.items!${base?._id}`, base).map((item) => [item._id, item]),
  );
  for (const item of collect(`!scenes.tokens.delta.items!${ids.join(".")}`, docs[key])) {
    if (item._tombstone) items.delete(item._id);
    else items.set(item._id, item);
  }
  return [...items.values()];
}

function baseActor(docs, deltaKey) {
  const [scene, token] = parseKey(deltaKey).ids;
  return docs[`!actors!${docs[`!scenes.tokens!${scene}.${token}`]?.actorId}`];
}

/** Why the migration created a document, or nothing if it should not have. */
function createdBecause(docs, key, { _id, _tombstone, type, name, system = {} }) {
  const { collection } = parseKey(key);
  if (collection === "folders")
    return type === "Compendium" ? "folder for PF1e's compendiums" : null;
  if (!isItem(collection)) return null;
  if (_tombstone) {
    const base = baseActor(docs, key);
    const inherited = docs[`!actors.items!${base?._id}.${_id}`];
    return inherited?.type === "skill" ? "inherited skill the token has its own version of" : null;
  }
  if (type === "skill") return "skill that became an item";
  if (type === "spellcasting") return "spellbook that became an item";
  if (type !== "feat" || system.subType !== "misc") return null;
  const targets = rows(system.changes).map((change) => change.target);
  if (targets.length && targets.every((t) => /^(\w+Speed|flyManeuverability)$/.test(t))) {
    return "speed that became an item";
  }
  return name === "Arbitrary Bonuses" ? "bonus that became an item" : null;
}

/* -------------------------------------------- */
/*  Single values                               */
/* -------------------------------------------- */

/** Compare every value in `system` that no other check covers. */
function compareFields({ after, key, collection, was, is, report, explain, skip = () => false }) {
  const [old, now] = [flatten({ system: was.system }), flatten({ system: is.system })];
  const base = collection === DELTAS ? baseActor(after, key) : null;
  const type = collection === DELTAS ? ACTORS : isItem(collection) ? was.type : collection;
  const movedTo = new Set(
    MOVED.filter(([from]) => !isEmpty(old.get(from)) && !now.has(from)).map(([, to]) => to),
  );
  const paths = new Set([...old.keys(), ...now.keys()]);

  for (const path of [...paths].sort()) {
    if (COVERED.test(path) || skip(path) || movedTo.has(path)) continue;
    const [from, to] = [old.get(path), now.get(path)];
    if (isDeepStrictEqual(from, to)) continue;

    if (path in V12_DEFAULTS && to === undefined) {
      if (from === V12_DEFAULTS[path] || (from !== false && from !== 0 && isEmpty(from)))
        explain("default v12 does not store", path);
      else report(`${path}: ${show(from)} → nothing`);
      continue;
    }
    const target = MOVED.find(([source]) => source === path)?.[1];
    if (target && !isEmpty(from) && to === undefined) {
      const isUnused = target === "system.uses.cost" && !was.system.uses.per && !now.has(target);
      if (isDeepStrictEqual(from, now.get(target))) explain("moved", `${path} → ${target}`);
      else if (isUnused) explain("uses of an item without a recharge period", path);
      else report(`${path} → ${target}: ${show(from)} → ${show(now.get(target))}`);
      continue;
    }
    const isLostZero = from === 0 && to === undefined && ZERO_MATTERS.test(path);
    if (isEmpty(from) && isEmpty(to) && !isLostZero) continue;
    if (typeof from === "string" && typeof to === "number" && Number(from) === to) {
      explain("text that became a number", path);
      continue;
    }
    if (from === undefined && WRITTEN_DEFAULTS[path] === to) {
      explain("default v12 writes", path);
      continue;
    }
    if (
      from === undefined &&
      type === TECHNIQUE &&
      /^system\.(automation|weaponAttack)\./.test(path)
    ) {
      explain("default our technique model writes", path);
      continue;
    }
    if (from === undefined && base && isDeepStrictEqual(get(base, path), to)) {
      explain("copied from the base actor", path);
      continue;
    }
    // PF1e keeps a challenge rating as a step, next to the old number.
    if (path === "system.details.cr.offset" && from === undefined) {
      const cr = (doc) => get(doc, "system.details.cr.base") ?? null;
      if (cr(was) === cr(is)) {
        explain("challenge rating as a step", path);
        continue;
      }
    }
    if (path === "system.armor.acp" && from < 0 && to === -from) {
      explain("armor check penalty without its sign", path);
      continue;
    }
    const facts = { path, doc: was, system: was.system, now: is.system };
    const rule = EXPLAINED.find(
      ({ on = type, path: pattern, when = () => true }) =>
        on === type && pattern.test(path) && to === undefined && when(facts),
    );
    if (rule) explain(rule.reason, path);
    else report(`${path}: ${show(from)} → ${show(to)}`);
  }
}

/** Every value by path. Lists count as one value. */
function flatten(object, prefix = "", out = new Map()) {
  for (const [key, value] of Object.entries(object ?? {})) {
    const path = prefix ? `${prefix}.${key}` : key;
    const isBranch = value && typeof value === "object" && !Array.isArray(value);
    if (isBranch && Object.keys(value).length) flatten(value, path, out);
    else out.set(path, value);
  }
  return out;
}

function isEmpty(value) {
  if (value && typeof value === "object") return !Object.keys(value).length;
  return !value;
}

function get(object, path) {
  return path.split(".").reduce((value, key) => value?.[key], object);
}

/* -------------------------------------------- */
/*  Database                                    */
/* -------------------------------------------- */

/** `!actors.items!A.B` → collection `actors.items`, ids `[A, B]`. */
function parseKey(key) {
  const [, collection, ids] = key.split("!");
  return { collection, ids: ids.split(".") };
}

/** A readable place for a document: "actors.items Actor name > Item name". */
function describe(docs, key) {
  const { collection, ids } = parseKey(key);
  const parts = collection.split(".");
  const names = parts.map((_, depth) => {
    const parent =
      docs[`!${parts.slice(0, depth + 1).join(".")}!${ids.slice(0, depth + 1).join(".")}`];
    return parent?.name ?? null;
  });
  return `${collection} ${names.filter(Boolean).join(" > ")} [${ids.at(-1)}]`;
}

/**
 * Read every document of a world without writing to its folder. The copy follows
 * links, because one that still pointed at the world would be written to.
 */
export async function readWorld(folder) {
  const { ClassicLevel } = await import("classic-level");
  const source = join(resolve(folder), "data");
  if (!existsSync(source)) throw new Error(`${folder} is not a world folder`);
  const copy = mkdtempSync(join(tmpdir(), "naruto-world-"));
  try {
    for (const name of readdirSync(source)) {
      const folder = join(source, name);
      if (!existsSync(join(folder, "CURRENT"))) continue;
      mkdirSync(join(copy, name));
      for (const file of readdirSync(folder)) {
        const from = join(folder, file);
        if (statSync(from).isFile())
          copyFileSync(from, join(copy, name, file), constants.COPYFILE_FICLONE);
      }
    }
    const docs = {};
    for (const name of readdirSync(copy)) {
      const db = new ClassicLevel(join(copy, name), { valueEncoding: "json" });
      await db.open({ createIfMissing: false });
      for await (const [key, doc] of db.iterator()) docs[key] = doc;
      await db.close();
    }
    return docs;
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
}

async function main() {
  const args = process.argv.slice(2);
  const folders = args.filter((arg) => !arg.startsWith("--"));
  if (folders.length !== 2) {
    console.error("Usage: node tools/compare-worlds.mjs <v13 world folder> <v14 world folder>");
    process.exitCode = 2;
    return;
  }
  const [before, after] = [await readWorld(folders[0]), await readWorld(folders[1])];
  const { counts, explained, unexpected } = compareWorlds(before, after);

  console.log("Documents (before → after):");
  for (const [name, [was, is]] of [...counts].sort()) {
    console.log(`  ${name}: ${was} → ${is}`);
  }
  console.log("\nExplained differences:");
  const reasons = new Map();
  for (const [line, count] of explained) {
    const reason = args.includes("--explain") ? line : line.split(":")[0];
    reasons.set(reason, (reasons.get(reason) ?? 0) + count);
  }
  for (const [reason, count] of [...reasons].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${count} × ${reason}`);
  }
  console.log("\nNot checked:");
  for (const line of NOT_CHECKED) console.log(`  ${line}`);
  console.log(`\nUnexplained differences: ${unexpected.length}`);
  for (const line of unexpected) console.log(`  ${line}`);
  if (unexpected.length) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
