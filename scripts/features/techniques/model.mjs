/**
 * Naruto D20 — Technique Data Model
 *
 * Extends PF1e's model for items with actions, which provides the description,
 * changes, script calls, notes, links and actions. This file adds what makes an
 * item a technique.
 */

import { TECHNIQUE_ITEM_TYPE } from "../../core/constants.mjs";
import { planTechniqueUpdate } from "../../migrations/techniques.mjs";
import {
  applyTechniqueSystemDefaults,
  LEGACY_MAINTENANCE_KEYS,
  legacyAutomationToMaintenance,
} from "./defaults.mjs";
import { renderTechniqueHeader } from "./header.mjs";
import { convertTechniqueSource } from "./source-conversion.mjs";
import { performTechnique } from "./use.mjs";
import { migrateLegacyWeaponAttack } from "./weapon-attack-migrate.mjs";

/** Complexity lookup — Appendix B, Table B-1. */
export const COMPLEXITY_TABLE = {
  "Extremely Easy": { learnMod: 1, successes: 1, skillMod: 0, performMod: -10 },
  "Very Easy": { learnMod: 1, successes: 1, skillMod: 0, performMod: -5 },
  Easy: { learnMod: 1, successes: 1, skillMod: 0, performMod: -1 },
  "E-Class": { learnMod: 1, successes: 1, skillMod: 0, performMod: 0 },
  "D-Class": { learnMod: 2, successes: 1, skillMod: 0, performMod: 1 },
  "C-Class": { learnMod: 3, successes: 2, skillMod: 1, performMod: 3 },
  "B-Class": { learnMod: 4, successes: 3, skillMod: 2, performMod: 5 },
  "A-Class": { learnMod: 5, successes: 4, skillMod: 3, performMod: 7 },
  "S-Class": { learnMod: 6, successes: 5, skillMod: 4, performMod: 10 },
  "SS-Class": { learnMod: 7, successes: 6, skillMod: 5, performMod: 15 },
  Epic: { learnMod: 15, successes: 8, skillMod: 8, performMod: 20 },
};

/** Mastery bonuses by step (0–5). Index = mastery step. See transcricao_tecnicas.md. */
export const MASTERY_PERFORM = [0, 1, 2, 3, 4, 6]; // bonus to Perform roll + threshold ranks
export const MASTERY_LEVEL = [0, 0, 1, 2, 3, 5]; // effective-level offset (acts as cl offset)
export const MASTERY_SAVES = [0, 1, 1, 2, 2, 3]; // bonus to saves vs the technique (situational)

/**
 * Successes required to *obtain* each mastery step (index = step being earned;
 * index 0 unused). Per learn_mechanics.md § Mastery table. Step 5's "2*" is a
 * footnote on the −2 learn-check penalty, not an extra success — kept as 2 here.
 */
export const MASTERY_SUCCESSES = [0, 1, 1, 1, 2, 2];

export const TECHNIQUE_DESCRIPTORS = [
  "*",
  "Acid",
  "Air",
  "Armed",
  "Armed or Punch",
  "Armor",
  "Chaotic",
  "Cold",
  "Combination",
  "Darkness",
  "Death",
  "Earth",
  "Electric",
  "Evil",
  "Fear",
  "Fire",
  "Force",
  "Good",
  "Grapple",
  "Hijutsu",
  "Kick",
  "Kick or Punch",
  "Kinjutsu",
  "Language-Dependent",
  "Lawful",
  "Light",
  "Lost Hijutsu",
  "Lost Kinjutsu",
  "Mind-Affecting",
  "Mind-Affecting Fear",
  "Negative Energy",
  "Poison",
  "Punch",
  "Punch or Kick",
  "Sleep",
  "Sonic",
  "Summoning",
  "Teleportation",
  "varies",
  "Varies",
  "Water",
  "Wind",
  "Wood",
];

function collectionHas(value, entry) {
  if (value instanceof Set) return value.has(entry);
  if (Array.isArray(value)) return value.includes(entry);
  return value?.[entry] === true || Object.values(value ?? {}).includes(entry);
}

/** Compute technique stats from persisted source fields. Never persist this result. */
export function computeTechniqueDerived(system = {}) {
  const c = COMPLEXITY_TABLE[system.complexity] ?? COMPLEXITY_TABLE["E-Class"];
  let { learnMod, successes } = c;
  const { skillMod, performMod } = c;
  const descriptors = system.descriptors ?? new Set();

  // Success modifiers from special descriptors. The same delta applies to
  // both learning and mastering (per learn_mechanics.md § Mastery).
  let successModifier = 0;
  if (system.isHijutsu || collectionHas(descriptors, "Hijutsu")) successModifier += 1;
  if (system.isKinjutsu || collectionHas(descriptors, "Kinjutsu")) successModifier += 2;
  if (system.isCombination || collectionHas(descriptors, "Combination")) {
    learnMod += 5;
    successModifier -= 2;
  }
  successes = Math.max(1, successes + successModifier);

  const rank = Math.max(1, Number(system.rank ?? 1) || 1);
  const mastery = Math.max(0, Math.min(5, Number(system.mastery ?? 0) || 0));

  return {
    learnDC: 10 + rank + learnMod,
    performDC: 10 + rank + performMod,
    successes,
    successModifier,
    skillThreshold: Math.max(1, rank + skillMod - 3),
    // EP cost to learn instantly via Empathy — same rank/complexity inputs as
    // skillThreshold, but without the -3 offset (that offset only applies to
    // the Perform-check skill-rank bypass, not the Empathy purchase cost).
    empathyCost: Math.max(1, rank + skillMod),
    masteryPerform: MASTERY_PERFORM[mastery],
    masteryLevel: MASTERY_LEVEL[mastery],
    masterySaves: MASTERY_SAVES[mastery],
  };
}

/** Replace the oldest automation keys with today's maintenance block, in place. */
function migrateLegacyAutomation(automation) {
  if (!automation) return;
  const maintenance = legacyAutomationToMaintenance(automation);
  if (!maintenance) return;
  automation.maintenance ??= maintenance;
  for (const key of LEGACY_MAINTENANCE_KEYS) delete automation[key];
}

/** Build the model class. PF1e's base classes only exist once Foundry is starting. */
export function createTechniqueDataModel() {
  class TechniqueDataModel extends pf1.models.item.abstract.ActionItemModel {
    static metadata = Object.freeze({ ...super.metadata, type: TECHNIQUE_ITEM_TYPE });

    static defineSchema() {
      const fields = foundry.data.fields;
      const opt = { required: false };

      const linkList = () =>
        new fields.ArrayField(new fields.EmbeddedDataField(pf1.models.components.LinkModel), opt);

      const prerequisiteRow = () =>
        new fields.SchemaField({
          _id: new fields.StringField({
            required: true,
            blank: false,
            initial: () => foundry.utils.randomID(8),
          }),
          uuid: new fields.StringField({ required: true, blank: false }),
          name: new fields.StringField({ ...opt, blank: true, initial: "" }),
          img: new fields.StringField({ ...opt, blank: true, initial: "" }),
          minimumMastery: new fields.NumberField({
            ...opt,
            integer: true,
            initial: 0,
            min: 0,
            max: 5,
          }),
        });

      const damagePartRow = () =>
        new fields.SchemaField({
          formula: new fields.StringField({ ...opt, blank: true, initial: "" }),
          types: new fields.ArrayField(new fields.StringField({ blank: false, required: true }), {
            ...opt,
            initial: [],
          }),
        });

      return {
        ...super.defineSchema({}),
        // PF1e's limited uses. Rank mastery keeps its once-per-day free use here.
        ...pf1.models.item.factory.resource(),

        // Whether the changes apply. PF1e has no such toggle outside buffs.
        active: new fields.BooleanField({ ...opt, initial: false }),

        // PF1e's links plus prerequisites, which carry a minimum mastery.
        links: new fields.SchemaField(
          {
            prerequisites: new fields.ArrayField(prerequisiteRow(), opt),
            supplements: linkList(),
            children: linkList(),
          },
          opt,
        ),

        // ── Naruto-specific ────────────────────────────────────
        discipline: new fields.StringField({ ...opt, blank: true, initial: "Ninjutsu" }),
        subtype: new fields.StringField({ ...opt, blank: true, initial: "" }),
        descriptors: new fields.SetField(
          new fields.StringField({ blank: false, required: true }),
          opt,
        ),
        rank: new fields.NumberField({
          required: true,
          integer: true,
          initial: 1,
          min: 1,
          max: 15,
        }),
        complexity: new fields.StringField({ ...opt, blank: true, initial: "E-Class" }),
        mastery: new fields.NumberField({
          required: true,
          integer: true,
          initial: 0,
          min: 0,
          max: 5,
        }),

        learning: new fields.SchemaField(
          {
            learned: new fields.BooleanField({ ...opt, initial: false }),
            ignorePrerequisites: new fields.BooleanField({ ...opt, initial: false }),
            // True when the technique was learned by spending Empathy Points
            // (bypassing the learn-check progression) rather than by training.
            learnedViaEmpathy: new fields.BooleanField({ ...opt, initial: false }),
            progress: new fields.NumberField({ ...opt, integer: true, initial: 0, min: 0 }),
            // GM override for the target progress required to learn this
            // technique, in the units of `mode`. Null → fall
            // back to the rules-derived, mode-scaled value.
            successesOverride: new fields.NumberField({
              ...opt,
              integer: true,
              nullable: true,
              initial: null,
              min: 1,
            }),
            // Training mode that progress, attemptsUsed and successesOverride were
            // counted in. Blank on runs older than this field.
            mode: new fields.StringField({ ...opt, blank: true, initial: "" }),
            attemptsUsed: new fields.NumberField({ ...opt, integer: true, initial: 0, min: 0 }),
            failureInsight: new fields.NumberField({
              ...opt,
              integer: true,
              initial: 0,
              min: 0,
              max: 5,
            }),
            trainingBlocks: new fields.NumberField({ ...opt, integer: true, initial: 0, min: 0 }),
            chakraSpent: new fields.NumberField({ ...opt, integer: true, initial: 0, min: 0 }),
            lastTrainingAt: new fields.NumberField({ ...opt, integer: true, initial: 0, min: 0 }),
            selectedDiscipline: new fields.StringField({ ...opt, blank: true, initial: "" }),
            actionPointBonus: new fields.NumberField({
              ...opt,
              integer: true,
              initial: 0,
              min: 0,
              max: 6,
            }),
          },
          opt,
        ),

        // In-progress tracking for *mastering* the current step. The achieved
        // step lives in `mastery`; this holds the run toward `mastery + 1`.
        masteryLearning: new fields.SchemaField(
          {
            progress: new fields.NumberField({ ...opt, integer: true, initial: 0, min: 0 }),
            successesOverride: new fields.NumberField({
              ...opt,
              integer: true,
              nullable: true,
              initial: null,
              min: 1,
            }),
            // Training mode that progress, attemptsUsed and successesOverride were
            // counted in. Blank on runs older than this field.
            mode: new fields.StringField({ ...opt, blank: true, initial: "" }),
            attemptsUsed: new fields.NumberField({ ...opt, integer: true, initial: 0, min: 0 }),
            failureInsight: new fields.NumberField({
              ...opt,
              integer: true,
              initial: 0,
              min: 0,
              max: 5,
            }),
            trainingBlocks: new fields.NumberField({ ...opt, integer: true, initial: 0, min: 0 }),
            chakraSpent: new fields.NumberField({ ...opt, integer: true, initial: 0, min: 0 }),
            lastTrainingAt: new fields.NumberField({ ...opt, integer: true, initial: 0, min: 0 }),
            actionPointBonus: new fields.NumberField({
              ...opt,
              integer: true,
              initial: 0,
              min: 0,
              max: 6,
            }),
          },
          opt,
        ),

        isHijutsu: new fields.BooleanField({ ...opt, initial: false }),
        isKinjutsu: new fields.BooleanField({ ...opt, initial: false }),
        isCombination: new fields.BooleanField({ ...opt, initial: false }),

        chakraCost: new fields.NumberField({ required: true, integer: true, initial: 1, min: 0 }),

        activation: new fields.StringField({ ...opt, blank: true, initial: "standard" }),
        range: new fields.StringField({ ...opt, blank: true, initial: "" }),
        target: new fields.StringField({ ...opt, blank: true, initial: "" }),
        area: new fields.StringField({ ...opt, blank: true, initial: "" }),
        duration: new fields.StringField({ ...opt, blank: true, initial: "" }),
        save: new fields.StringField({ ...opt, blank: true, initial: "" }),
        chakraResistance: new fields.BooleanField({ ...opt, initial: false }),

        compHandSeals: new fields.BooleanField({ ...opt, initial: false }),
        compHalfSeals: new fields.BooleanField({ ...opt, initial: false }),
        compConcentration: new fields.BooleanField({ ...opt, initial: false }),
        compMobility: new fields.BooleanField({ ...opt, initial: false }),
        compFocus: new fields.BooleanField({ ...opt, initial: false }),
        compEmpower: new fields.BooleanField({ ...opt, initial: false }),
        compMastery: new fields.BooleanField({ ...opt, initial: false }),
        compExpendable: new fields.BooleanField({ ...opt, initial: false }),
        compPhysical: new fields.BooleanField({ ...opt, initial: false }),
        compXpCost: new fields.BooleanField({ ...opt, initial: false }),

        performMiscBonus: new fields.NumberField({ ...opt, integer: true, initial: 0 }),

        attackAdjustments: new fields.SchemaField(
          {
            sizeBonus: new fields.NumberField({ ...opt, integer: true, initial: 0 }),
            critConfirmBonus: new fields.StringField({ ...opt, blank: true, initial: "" }),
          },
          opt,
        ),

        weaponAttack: new fields.SchemaField(
          {
            enabled: new fields.BooleanField({ ...opt, initial: false }),
            filter: new fields.StringField({
              ...opt,
              blank: false,
              initial: "meleeWeapon",
              choices: [
                "meleeWeapon",
                "rangedWeapon",
                "thrownWeapon",
                "unarmedOnly",
                "meleeOrUnarmed",
              ],
            }),
            damageMode: new fields.StringField({
              ...opt,
              blank: false,
              initial: "add",
              choices: ["add", "replace"],
            }),
            held: new fields.StringField({
              ...opt,
              blank: true,
              initial: "",
              choices: ["", "onehanded", "twohanded"],
            }),
            charge: new fields.BooleanField({ ...opt, initial: false }),
            iteratives: new fields.BooleanField({ ...opt, initial: true }),
            attackBonus: new fields.StringField({ ...opt, blank: true, initial: "" }),
            damageParts: new fields.ArrayField(damagePartRow(), { ...opt, initial: [] }),
            nonCritDamageParts: new fields.ArrayField(damagePartRow(), { ...opt, initial: [] }),
            extraAttacks: new fields.ArrayField(
              new fields.SchemaField({
                formula: new fields.StringField({ ...opt, blank: true, initial: "" }),
                name: new fields.StringField({ ...opt, blank: true, initial: "" }),
              }),
              { ...opt, initial: [] },
            ),
            suppressNaturalAttack: new fields.BooleanField({ ...opt, initial: false }),
            suppressAbilityDamage: new fields.BooleanField({ ...opt, initial: false }),
            suppressDamageBonuses: new fields.BooleanField({ ...opt, initial: false }),
          },
          opt,
        ),

        // ── Buff Automation ────────────────────────────────────
        automation: new fields.SchemaField(
          {
            enabled: new fields.BooleanField({ ...opt, initial: true }),
            dispelCheck: new fields.BooleanField({ ...opt, initial: false }),
            skillCheck: new fields.StringField({ ...opt, blank: true, initial: "" }),
            dispelBonusCap: new fields.NumberField({ ...opt, integer: true, min: 0, initial: 10 }),
            dispelCapPerMastery: new fields.NumberField({
              ...opt,
              integer: true,
              min: 0,
              initial: 0,
            }),
            targetMode: new fields.StringField({
              ...opt,
              blank: false,
              initial: "auto",
              choices: ["auto", "self", "selected"],
            }),
            damageTransform: new fields.SchemaField(
              {
                enabled: new fields.BooleanField({ ...opt, initial: false }),
                multiplier: new fields.NumberField({ ...opt, integer: true, initial: 1, min: 1 }),
                damageType: new fields.StringField({ ...opt, blank: true, initial: "" }),
              },
              opt,
            ),
            empower: new fields.SchemaField(
              {
                enabled: new fields.BooleanField({ ...opt, initial: false }),
                mode: new fields.StringField({
                  ...opt,
                  blank: false,
                  initial: "damageBonus",
                  choices: ["damageBonus"],
                }),
                costPerStep: new fields.NumberField({ ...opt, integer: true, initial: 1, min: 1 }),
                formulaPerStep: new fields.StringField({ ...opt, blank: true, initial: "1d6" }),
                damageTypes: new fields.ArrayField(
                  new fields.StringField({ blank: false, required: true }),
                  { ...opt, initial: [] },
                ),
                maxStepsFormula: new fields.StringField({ ...opt, blank: true, initial: "" }),
                performIncreaseEvery: new fields.NumberField({
                  ...opt,
                  integer: true,
                  initial: 0,
                  min: 0,
                }),
                performIncreaseAmount: new fields.NumberField({
                  ...opt,
                  integer: true,
                  initial: 0,
                  min: 0,
                }),
              },
              opt,
            ),
            maintenance: new fields.SchemaField(
              {
                // Turn-start maintenance on/off. A maintained buff expires at turn start;
                // the engine then runs cost/waiver/choice before refreshing or ending it.
                enabled: new fields.BooleanField({ ...opt, initial: false }),
                // Cost resource paid each turn to keep the buff. "" = no cost (e.g. Champuru).
                resource: new fields.StringField({
                  ...opt,
                  blank: true,
                  initial: "",
                  choices: ["", "chakra", "hp", "chakraDamage"],
                }),
                // Cost amount: an HP roll formula ("1d4", "2") or a flat chakra amount ("1").
                cost: new fields.StringField({ ...opt, blank: true, initial: "1d4" }),
                // "prompt": dialog to pay or end. "forced": auto-pay with a guard (end if it
                // would drop HP below 1 / chakra cannot be paid). Never waived under "forced".
                policy: new fields.StringField({
                  ...opt,
                  blank: false,
                  initial: "prompt",
                  choices: ["prompt", "forced"],
                }),
                // Rounds the refresh duration lasts (ranks use 5/2/1; HP/mode use 1).
                interval: new fields.NumberField({ ...opt, integer: true, initial: 1, min: 1 }),
                // Mastery waiver: "step" waives the cost silently at mastery >= waiverStep;
                // "freeUse" offers a daily charge of `freeRounds` free rounds as a prompt button.
                waiver: new fields.StringField({
                  ...opt,
                  blank: true,
                  initial: "",
                  choices: ["", "step", "freeUse"],
                }),
                waiverStep: new fields.NumberField({ ...opt, integer: true, initial: 2, min: 0 }),
                freeRounds: new fields.NumberField({ ...opt, integer: true, initial: 5, min: 1 }),
                // Per-turn choice. "mode": keep/switch/break between named variant buffs (Dex/Str).
                choice: new fields.StringField({
                  ...opt,
                  blank: true,
                  initial: "",
                  choices: ["", "mode"],
                }),
                allowStanceStacking: new fields.BooleanField({ ...opt, initial: false }),
                heal: new fields.StringField({ ...opt, blank: true, initial: "" }),
                // Temporary chakra gained each turn; it adds up and leaves with the buff.
                tempChakra: new fields.StringField({ ...opt, blank: true, initial: "" }),
                clearConditions: new fields.StringField({ ...opt, blank: true, initial: "" }),
                // Entry-time element selection (chosen once on entry, reused while active).
                element: new fields.BooleanField({ ...opt, initial: false }),
                // Mastery step at/above which two elements are chosen (1d6 + 1d6).
                elementDoubleStep: new fields.NumberField({
                  ...opt,
                  integer: true,
                  initial: 5,
                  min: 0,
                }),
              },
              opt,
            ),
          },
          opt,
        ),
      };
    }

    /** Also runs on partial updates, so it must not add keys that were not there. */
    static migrateData(source, ...args) {
      migrateLegacyWeaponAttack(source);
      migrateLegacyAutomation(source.automation);

      // Legacy: description was a plain HTMLField string.
      if (typeof source.description === "string") {
        source.description = { value: source.description, summary: "", instructions: "" };
      }

      // Before PF1e's own conversion, which would replace every ID.
      convertTechniqueSource(source);
      return super.migrateData(source, ...args);
    }

    /** Creation saves the converted data as a whole, so nothing stays pending. */
    async _preCreate(data, options, user) {
      const allowed = await super._preCreate(data, options, user);
      if (allowed === false) return false;
      if (Object.keys(this._pending ?? {}).length) {
        this.parent.updateSource({ system: { _pending: globalThis._del } });
      }
    }

    /**
     * A technique that came inside an imported actor or scene was never created
     * or migrated on its own. PF1e would refuse every edit to it, so the first
     * one saves the converted data too.
     */
    async _preUpdate(changed, context, user) {
      const { ForcedReplacement } = foundry.data.operators;
      if (changed.system && !(changed.system instanceof ForcedReplacement)) {
        if (Object.keys(this._pending ?? {}).length) {
          const edited = this.parent.clone({}, { keepId: true });
          edited.updateSource({ system: changed.system });
          Object.assign(changed, planTechniqueUpdate(edited));
        }
      }
      return super._preUpdate(changed, context, user);
    }

    prepareBaseData() {
      super.prepareBaseData();
      applyTechniqueSystemDefaults(this, { schema: this.schema, collectionType: "set" });
      // PF1e's item sheet asks for a copy of every trait, and takes this one for its own.
      const { descriptors } = this;
      Object.defineProperty(descriptors, "clone", { value: () => new Set(descriptors) });
    }

    /** PF1e would turn our free-form descriptors into a spell descriptor trait. */
    _prepareTraits() {
      const { descriptors } = this;
      super._prepareTraits();
      this.descriptors = descriptors;
    }

    /** The changes only reach the actor while the technique is active. */
    get isActive() {
      return this.active === true;
    }

    async setActive(active, context) {
      return this.parent.update({ "system.active": active }, context);
    }

    _activeStateChange(changed) {
      return changed.system?.active;
    }

    /** Performing a technique does not depend on its bonuses being active. */
    get canUse() {
      return true;
    }

    /** Every way PF1e has to use an item leads here: sheets, hotbar, token HUD and macros. */
    async use({ actionId, event, ev, token } = {}) {
      const item = this.parent;
      const id = actionId || item.defaultAction?.id;
      if (!id) {
        ui.notifications.warn(
          game.i18n.format("NarutoD20.Notifications.NoActionsConfigured", { name: item.name }),
        );
        return;
      }
      return performTechnique(item, id, event ?? ev ?? null, { token });
    }

    /** PF1e's description with the technique's stat block as its header. */
    async getDescription(options = {}) {
      const body = await super.getDescription(options);
      if (options.header === false) return body;
      const chatcard = options.chatcard === true;
      return (await renderTechniqueHeader(this.parent, { chatcard })) + body;
    }

    async getChatData(options) {
      const data = await super.getChatData(options);
      if (this.chakraResistance) {
        const common = data.properties.find((group) => group.id === "common");
        common?.value.push({
          text: game.i18n.localize("NarutoD20.Technique.ChakraResistance.Label"),
        });
      }
      return data;
    }

    static COMPLEXITY_TABLE = COMPLEXITY_TABLE;

    /** Computed stats from rank + complexity. Never stored. */
    get derived() {
      return computeTechniqueDerived(this);
    }
  }

  return TechniqueDataModel;
}
