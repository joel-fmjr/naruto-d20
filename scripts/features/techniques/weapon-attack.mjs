import { askDialog } from "../../ui/dialogs.mjs";
import { getTechniqueCasterLevel } from "./rolldata.mjs";
import {
  applyEmpowerDamage,
  applyTechniqueAttackAdjustments,
  keepActionChanges,
} from "./action-use-adjustments.mjs";
import { setTechniqueSaveDCContext } from "./save-dc.mjs";
import { getActiveElements } from "../automation/maintenance/element-damage.mjs";
import {
  getTechniqueDamageTransformConfig,
  markTechniqueDamageTransform,
} from "../automation/combat/damage-transform.mjs";
import { applyStrengthRankCombatToDamage } from "../automation/combat/strength-rank-combat.mjs";
import { getActorStrengthRankLevel } from "../automation/ranks/effective-level.mjs";
import { restoreManualAttackBonuses } from "../../core/pf1-workarounds.mjs";
import {
  createDamagePart,
  normalizeDamagePartRows,
  typeCsvToArray,
} from "./weapon-attack-damage-parts.mjs";

/**
 * Pick the pf1 extraAttacks type for a technique that declares manual extra attacks.
 * `iteratives === false` forces "custom" (manual attacks, no BAB iteratives). Otherwise keep a
 * manual-capable original type, falling back to "advanced" when the original type can't hold
 * manual extras.
 */
export function chooseExtraAttacksType({ originalType, originalSupportsManual, iteratives }) {
  if (iteratives === false) return "custom";
  if (!originalSupportsManual) return "advanced";
  return originalType;
}

export function getTechniqueWeaponAttackConfig(item) {
  const wa = item.system?.weaponAttack;
  if (!wa?.enabled) return null;

  const suppressions = [];
  if (wa.suppressNaturalAttack) suppressions.push("naturalAttack");
  if (wa.suppressAbilityDamage) suppressions.push("abilityDamage");
  if (wa.suppressDamageBonuses) suppressions.push("damageBonuses");

  return {
    filter: wa.filter,
    damageMode: wa.damageMode,
    attackBonus: String(wa.attackBonus ?? ""),
    damageParts: normalizeDamagePartRows(wa.damageParts),
    nonCritDamageParts: normalizeDamagePartRows(wa.nonCritDamageParts),
    extraAttacks: (wa.extraAttacks ?? []).filter((e) => e.formula),
    held: wa.held ?? "",
    charge: wa.charge === true,
    iteratives: wa.iteratives !== false,
    suppressedBonuses: suppressions,
  };
}

export async function rollSelectedWeaponAttackWithTechnique({
  technique,
  techniqueAction,
  actor,
  config,
  event,
  token = null,
  empower = null,
}) {
  const selection = await selectTechniqueWeaponAttack(actor, technique, config);
  if (!selection) return null;

  const hook = (actionUse) => {
    if (actionUse.actor?.id !== actor.id) return;
    if (actionUse.item?.id !== selection.item.id) return;
    if (actionUse.action?.id !== selection.action.id) return;

    decorateActionUseChatData(actionUse, technique, techniqueAction);
    keepActionChanges(actionUse.shared.action, () => applyToActionUse(actionUse), cleanup);
  };

  const applyToActionUse = (actionUse) => {
    actionUse.shared.rollData.cl = getTechniqueCasterLevel(technique, actor);
    actionUse.shared.rollData.strRankLevel = getActorStrengthRankLevel(actor);
    applyTechniqueSave(actionUse, technique, techniqueAction, cleanup);
    markTechniqueDamageTransform(actionUse, getTechniqueDamageTransformConfig(technique), cleanup);
    if (config.damageMode === "replace") {
      replaceActionDetails(actionUse, techniqueAction, cleanup);
      applyTechniqueElementDamageToActionUse(
        actionUse,
        getActiveElements(actor, technique),
        cleanup,
      );
    }
    applyTechniqueBonusSuppressions(actionUse, config.suppressedBonuses, cleanup);
    if (config.attackBonus) actionUse.shared.attackBonus.push(config.attackBonus);
    applyTechniqueWeaponAttackDamageParts(actionUse, config, cleanup);

    applyTechniqueAttackAdjustments(actionUse, technique, cleanup);
    applyEmpowerDamage(actionUse, empower, cleanup);

    if (config.extraAttacks?.length) applyTechniqueExtraAttacks(actionUse, config, cleanup);
  };

  const cleanup = [];
  Hooks.on("pf1.action.init", hook);
  try {
    const options = { actionId: selection.action.id, skipDialog: false, event, token };
    if (config.held) options.held = config.held;
    if (config.charge) options.charge = true;

    return await selection.item.use(options);
  } finally {
    Hooks.off("pf1.action.init", hook);
    for (const restore of cleanup.reverse()) restore();
  }
}

function applyTechniqueExtraAttacks(actionUse, config, cleanup) {
  const { action } = actionUse.shared;
  const previous = action.extraAttacks;
  const manual = previous?.manual ?? [];
  action.extraAttacks = {
    ...previous,
    type: chooseExtraAttacksType({
      originalType: previous?.type,
      originalSupportsManual: pf1.config.extraAttacks[previous?.type]?.manual === true,
      iteratives: config.iteratives,
    }),
    manual: [...manual, ...config.extraAttacks],
  };
  cleanup.push(() => {
    action.extraAttacks = previous;
  });
  restoreManualAttackBonuses(actionUse);
}

export function applyTechniqueWeaponAttackDamageParts(actionUse, config, cleanup = []) {
  const action = actionUse?.shared?.action;
  if (!action) return;

  const fallbackTypes = getPrimaryWeaponDamageTypes(action);
  const inheritTypes = config?.damageMode === "add";
  const toParts = (rows) =>
    normalizeDamagePartRows(rows).map(({ formula, types }) =>
      createDamagePart({
        formula,
        types: inheritTypes && !types.length ? fallbackTypes : types,
      }),
    );
  const damageParts = toParts(config?.damageParts);
  const nonCritDamageParts = toParts(config?.nonCritDamageParts);
  if (!damageParts.length && !nonCritDamageParts.length) return;

  const previous = action.damage;
  action.damage = {
    ...previous,
    parts: [...(previous?.parts ?? []), ...damageParts],
    nonCritParts: [...(previous?.nonCritParts ?? []), ...nonCritDamageParts],
  };
  cleanup.push(() => {
    action.damage = previous;
  });
}

function getPrimaryWeaponDamageTypes(action) {
  return typeCsvToArray(action?.damage?.parts?.[0]?.types);
}

export function applyTechniqueBonusSuppressions(actionUse, suppressions = [], cleanup = []) {
  if (!suppressions?.length) return;

  const actions = [actionUse.shared?.action, actionUse.shared?.rollData?.action].filter(Boolean);
  const uniqueActions = Array.from(new Set(actions));
  if (suppressions.includes("abilityDamage")) {
    for (const action of uniqueActions) suppressAbilityDamage(action, cleanup);
  }
  if (suppressions.includes("naturalAttack")) {
    for (const action of uniqueActions) suppressNaturalAttackBonuses(action, cleanup);
  }
  if (suppressions.includes("damageBonuses")) {
    for (const action of uniqueActions) markSuppressDamageBonuses(action, cleanup);
  }
}

const SUPPRESS_DAMAGE_BONUSES = "__narutoD20SuppressDamageBonuses";

function markSuppressDamageBonuses(action, cleanup) {
  const previous = action[SUPPRESS_DAMAGE_BONUSES];
  action[SUPPRESS_DAMAGE_BONUSES] = true;
  cleanup.push(() => {
    if (previous === undefined) delete action[SUPPRESS_DAMAGE_BONUSES];
    else action[SUPPRESS_DAMAGE_BONUSES] = previous;
  });
}

/**
 * Empty the actor/item/enhancement damage Changes for a marked action so only the
 * technique's own damage parts (plus Strength and its Strength Rank bonus) roll. Runs on `pf1.action.damage.configure`, before PF1e folds the
 * changes into the roll.
 */
export function suppressMarkedDamageBonuses(action, changes, rollData = null) {
  if (!action?.[SUPPRESS_DAMAGE_BONUSES] || !Array.isArray(changes)) return;
  changes.length = 0;
  // Strength Rank acts as a raised Strength score, so it stays with the Strength
  // modifier: re-inject it only when the technique's damage uses Strength.
  applyStrengthRankCombatToDamage(action, changes, action?.item?.actor?.changes, rollData);
}

export function registerDamageBonusSuppression() {
  Hooks.on("pf1.action.damage.configure", (action, _options, { rollData, changes }) =>
    suppressMarkedDamageBonuses(action, changes, rollData),
  );
}

function suppressAbilityDamage(action, cleanup) {
  action.ability ??= {};
  const previous = action.ability.damage;
  action.ability.damage = "";
  cleanup.push(() => {
    action.ability.damage = previous;
  });
}

function suppressNaturalAttackBonuses(action, cleanup) {
  const previousAttackBonus = action.attackBonus;
  action.attackBonus = "";
  cleanup.push(() => {
    action.attackBonus = previousAttackBonus;
  });

  suppressNaturalAttackContexts(action, cleanup);

  const secondary = action.naturalAttack?.secondary;
  if (!secondary) return;

  const previousSecondaryAttackBonus = secondary.attackBonus;
  secondary.attackBonus = "0";
  cleanup.push(() => {
    secondary.attackBonus = previousSecondaryAttackBonus;
  });
}

function suppressNaturalAttackContexts(action, cleanup) {
  const item = action.item;
  if (typeof item?.getContextChanges !== "function") return;

  const previousGetContextChanges = item.getContextChanges;
  item.getContextChanges = function narutoTechniqueGetContextChanges(contexts, ...args) {
    if (Array.isArray(contexts)) {
      return previousGetContextChanges.call(
        this,
        contexts.filter((context) => context !== "nattack"),
        ...args,
      );
    }
    return previousGetContextChanges.call(this, contexts, ...args);
  };
  cleanup.push(() => {
    item.getContextChanges = previousGetContextChanges;
  });
}

export function applyTechniqueElementDamageToActionUse(actionUse, elements, cleanup = []) {
  if (!Array.isArray(elements) || !elements.length) return;

  const actions = [actionUse.shared?.action, actionUse.shared?.rollData?.action].filter(Boolean);
  const uniqueActions = Array.from(new Set(actions));
  for (const action of uniqueActions)
    applyTechniqueElementDamageToAction(action, elements, cleanup);
}

function applyTechniqueElementDamageToAction(action, elements, cleanup) {
  const previous = action.damage;
  const [first, ...others] = previous?.parts ?? [];
  if (!first) return;

  const elementParts =
    elements.length >= 2
      ? elements.slice(0, 2).map((type) => createDamagePart({ formula: "1d6", types: [type] }))
      : [createDamagePart({ formula: first.formula, types: [elements[0]] })];
  action.damage = { ...previous, parts: [...elementParts, ...others] };
  cleanup.push(() => {
    action.damage = previous;
  });
}

function decorateActionUseChatData(actionUse, technique, techniqueAction) {
  if (actionUse.getMessageData.__narutoTechniqueDecorated) return;

  const getMessageData = actionUse.getMessageData;
  actionUse.getMessageData = async function narutoTechniqueGetMessageData(...args) {
    const result = await getMessageData.apply(this, args);
    await applyTechniqueChatData(this, technique, techniqueAction);
    return result;
  };
  actionUse.getMessageData.__narutoTechniqueDecorated = true;
}

/** Turn PF1e's card for the weapon into the technique's own. */
async function applyTechniqueChatData(actionUse, technique, techniqueAction) {
  const { templateData, messageData, rollData } = actionUse.shared;
  if (!templateData) return;

  const chatData = await technique.system.getChatData({
    actionId: techniqueAction.id,
    chatcard: true,
    rollData,
  });

  // An unidentified weapon stays a secret on a technique's card too.
  const identified = templateData.identified !== false;
  Object.assign(templateData, {
    actionId: techniqueAction.id,
    name: identified ? `${technique.name} (${techniqueAction.name})` : technique.getName(true),
    description: {
      normal: chatData.unidentifiedDescription,
      identified: chatData.identifiedDescription,
    },
    summaryOnly: chatData.summaryOnly,
    summary: chatData.summary,
    actionDescription: techniqueAction.description,
    footerDescription: chatData.footerDescription,
    item: technique.toObject(),
    action: techniqueAction,
    header: { ...templateData.header, image: techniqueAction.img || technique.img },
  });

  const info = templateData.properties?.find((group) => group.css === "common-notes");
  if (info) {
    const own = chatData.properties?.find((group) => group.id === "common")?.value ?? [];
    const weaponOnly = info.value.filter((note) => !own.some(({ text }) => text === note.text));
    info.value = [...own, ...weaponOnly];
  }

  const metadata = messageData?.system;
  if (metadata) {
    metadata.item = { ...metadata.item, id: technique.id };
    metadata.action = { ...metadata.action, id: techniqueAction.id };
    if (!identified) {
      metadata.item.name = technique.name;
      metadata.item.description = chatData.identifiedDescription;
      metadata.action.name = techniqueAction.name;
      metadata.action.description = techniqueAction.description;
    }
  }
}

function applyTechniqueSave(actionUse, technique, techniqueAction, cleanup) {
  if (!techniqueAction?.save?.type) return;

  const selectedAction = actionUse.shared.action;
  const selectedRollAction = actionUse.shared.rollData?.action;
  if (!selectedAction || !selectedRollAction) return;

  const actionSave = cloneSave(selectedAction.save);
  const rollSave = cloneSave(selectedRollAction.save);
  selectedAction.save = cloneSave(techniqueAction.save);
  selectedRollAction.save = cloneSave(techniqueAction.save);

  const clearDCContext = setTechniqueSaveDCContext(selectedAction, technique, techniqueAction);
  const dcBonus = actionUse.shared.rollData.dcBonus ?? 0;
  actionUse.shared.rollData.dc = selectedAction.getDC(actionUse.shared.rollData) - dcBonus;
  cleanup.push(() => {
    clearDCContext();
    selectedAction.save = actionSave;
    selectedRollAction.save = rollSave;
  });
}

/**
 * Give the weapon's action the technique's damage, ability, range and notes.
 * PF1e keeps a few of the weapon's values apart before our hook runs, so those
 * are replaced as well.
 */
function replaceActionDetails(actionUse, techniqueAction, cleanup) {
  const { action, config, overrides } = actionUse.shared;
  const rollAction = actionUse.shared.rollData?.action;
  if (!action || !rollAction || !techniqueAction) return;

  // A technique is not held, so PF1e prepares ×1 for it when nothing was set.
  const damageMult = techniqueAction.ability?.damageMult ?? 1;
  for (const target of [action, rollAction]) {
    const { damage, ability, notes, range, target: aim, touch } = target;
    Object.assign(target, techniqueReplacement(target, techniqueAction, damageMult));
    cleanup.push(() =>
      Object.assign(target, { damage, ability, notes, range, target: aim, touch }),
    );
  }

  config.touch = action.touch;
  config.damageAbilityMultiplier = damageMult;
  if (overrides?.rangeIncrement === undefined) {
    config.rangeIncrement = 1;
    actionUse.prepareRange();
  }
}

/** New objects only, so neither the weapon's nor the technique's own data changes. */
function techniqueReplacement(target, source, damageMult) {
  const { deepClone } = foundry.utils;
  return {
    damage: {
      ...target.damage,
      parts: [...(source.damage?.parts ?? [])],
      critParts: [...(source.damage?.critParts ?? [])],
      nonCritParts: [...(source.damage?.nonCritParts ?? [])],
    },
    ability: {
      ...target.ability,
      damage: source.ability?.damage ?? "",
      damageMult,
      critRange: source.ability?.critRange ?? 20,
      critMult: source.ability?.critMult ?? 2,
    },
    notes: {
      ...target.notes,
      effect: [...(source.notes?.effect ?? [])],
      footer: [...(source.notes?.footer ?? [])],
    },
    range: deepClone(source.range ?? {}),
    target: deepClone(source.target ?? {}),
    touch: source.touch === true,
  };
}

function cloneSave(save) {
  return foundry.utils.deepClone(save ?? {});
}

/**
 * Lowercased descriptors that mean the technique strikes with an unarmed/natural
 * attack. `"Armed or Punch"` carries both an unarmed (punch) and an armed sense
 * and is handled in deriveAttackCategories.
 */
const UNARMED_DESCRIPTORS = new Set(["kick", "punch", "kick or punch", "punch or kick"]);

function normalizeDescriptorSet(descriptors) {
  const out = new Set();
  const add = (v) => {
    if (typeof v === "string") out.add(v.trim().toLowerCase());
  };
  if (descriptors instanceof Set || Array.isArray(descriptors)) {
    for (const d of descriptors) add(d);
  } else if (descriptors && typeof descriptors === "object") {
    for (const [k, v] of Object.entries(descriptors)) if (v === true) add(k);
  }
  return out;
}

/**
 * Derive which attack categories a technique may roll from its descriptors.
 * Unarmed descriptors (kick/punch variants) → natural attacks; `"Armed"` →
 * weapon attacks; `"Armed or Punch"` → both. Returns `{ allowUnarmed, allowArmed }`;
 * both false means the descriptors give no signal (caller falls back to filter).
 */
export function deriveAttackCategories(descriptors) {
  const set = normalizeDescriptorSet(descriptors);
  const hasArmedOrPunch = set.has("armed or punch");
  let allowUnarmed = hasArmedOrPunch;
  for (const d of UNARMED_DESCRIPTORS) {
    if (set.has(d)) {
      allowUnarmed = true;
      break;
    }
  }
  const allowArmed = set.has("armed") || hasArmedOrPunch;
  return { allowUnarmed, allowArmed };
}

/** Map a weaponAttack.filter value to unarmed/armed categories (fallback when
 *  descriptors give no signal). */
function categoriesFromFilter(filter) {
  if (filter === "unarmedOnly") return { allowUnarmed: true, allowArmed: false };
  if (filter === "meleeOrUnarmed") return { allowUnarmed: true, allowArmed: true };
  // meleeWeapon / rangedWeapon / thrownWeapon (and anything else) → armed weapons only
  return { allowUnarmed: false, allowArmed: true };
}

async function selectTechniqueWeaponAttack(actor, technique, config) {
  // The filter is the explicit UI configuration; use it as the authoritative source.
  // Before the weapon-attack UI existed, descriptors were the primary signal and the
  // filter was a fallback. Now that the filter is user-configured, descriptors would
  // override an intentional filter change (e.g. switching from "unarmedOnly" to
  // "meleeOrUnarmed" on a "Punch" technique had no effect).
  const categories = categoriesFromFilter(config.filter);
  const choices = collectTechniqueWeaponAttackChoices(actor, {
    allowUnarmed: categories.allowUnarmed,
    allowArmed: categories.allowArmed,
    weaponFilter: config.filter,
  });
  if (!choices.length) {
    ui.notifications.warn(
      game.i18n.format("NarutoD20.Notifications.NoWeaponAttack", {
        actor: actor.name,
        name: technique.name,
      }),
    );
    return null;
  }

  return askDialog({
    title: game.i18n.format("NarutoD20.App.ChooseAttack", { name: technique.name }),
    content: renderWeaponAttackSelectorContent(choices),
    buttons: [
      {
        action: "roll",
        label: game.i18n.localize("NarutoD20.Common.Roll"),
        default: true,
        read: (form) => {
          const checked = form.querySelector('input[name="weapon-attack-choice"]:checked');
          return choices[Number(checked.value)] ?? null;
        },
      },
      { action: "cancel", label: game.i18n.localize("Cancel"), value: null },
    ],
  });
}

function collectTechniqueWeaponAttackChoices(actor, { allowUnarmed, allowArmed, weaponFilter }) {
  const choices = [];
  const attackItems = actor.itemTypes?.attack ?? actor.items.filter((i) => i.type === "attack");

  // Unarmed: natural/unarmed attack items only (PF1e stamps subType "natural").
  if (allowUnarmed) {
    for (const item of attackItems) {
      if (item.system?.subType !== "natural") continue;
      addItemAttackChoices(choices, item, "attack", "any");
    }
  }

  // Armed: equipped weapons + weapon-derived attack items (subType "weapon").
  // Descriptors can't express melee vs ranged, so the weaponAttack.filter does.
  if (allowArmed) {
    const rangeMode = weaponRangeMode(weaponFilter);
    const weaponItems = actor.itemTypes?.weapon ?? actor.items.filter((i) => i.type === "weapon");
    for (const item of weaponItems) {
      if (item.system?.equipped !== true) continue;
      addItemAttackChoices(choices, item, "weapon", rangeMode);
    }
    for (const item of attackItems) {
      if (item.system?.subType !== "weapon") continue;
      addItemAttackChoices(choices, item, "attack", rangeMode);
    }
  }

  return choices;
}

/** Map a weaponAttack.filter value to the range mode used to pick armed attacks. */
export function weaponRangeMode(filter) {
  if (filter === "thrownWeapon") return "thrown";
  return filter === "rangedWeapon" ? "ranged" : "melee";
}

/**
 * rangeMode: "melee" (exclude ranged) | "ranged" (only ranged, incl. bows) |
 * "thrown" (only PF1e thrown attacks, actionType "twak") | "any".
 */
function addItemAttackChoices(choices, item, kind, rangeMode) {
  for (const action of item.actions ?? []) {
    if (!action.hasAttack) continue;
    if (rangeMode === "melee" && action.isRanged) continue;
    if (rangeMode === "ranged" && !action.isRanged) continue;
    if (rangeMode === "thrown" && action.actionType !== "twak") continue;
    choices.push({ item, action, kind });
  }
}

function renderWeaponAttackSelectorContent(choices) {
  const rows = choices
    .map(({ item, action, kind }, index) => {
      const checked = index === 0 ? "checked" : "";
      const actionName =
        action.name && action.name !== item.name ? ` - ${escapeHTML(action.name)}` : "";
      const kindLabel = game.i18n.localize(
        kind === "weapon" ? "NarutoD20.App.KindWeapon" : "NarutoD20.App.KindAttack",
      );
      return `
            <label style="display:flex; align-items:center; gap:6px; margin:3px 0; cursor:pointer;">
                <input type="radio" name="weapon-attack-choice" value="${index}" ${checked} style="flex-shrink:0; margin:0;">
                <img src="${escapeHTML(item.img)}" width="28" height="28" style="border:0; flex-shrink:0; object-fit:contain;">
                <span style="line-height:1.2;">
                    <strong style="display:block; font-size:0.85em;">${escapeHTML(item.name)}${actionName}</strong>
                    <small style="color:#888;">${kindLabel}</small>
                </span>
            </label>
        `;
    })
    .join("");

  return `<div class="form-group stacked">${rows}</div>`;
}

function escapeHTML(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[char],
  );
}
