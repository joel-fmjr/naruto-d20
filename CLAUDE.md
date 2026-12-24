# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this module does

Foundry VTT module for a Naruto D20 homebrew expansion on top of Pathfinder 1e (PF1e). It adds:
- A custom `Technique` item type with its own sheet and data model
- Chakra Pool and Chakra Reserve resources tracked in actor flags
- 5 Naruto disciplines (ckc, gnj, nin, tai, fui) as PF1e skill items, each with a "learn check"
- A Chakra tab on the actor sheet, and Hero Statistics injected into the Summary tab
- 4 elemental damage types (Earth, Water, Wind, Holy)
- Buff targets for chakra resources, learn checks and technique DCs that plug into PF1e's changes engine
- Technique learning and mastery, Tap Reserves, Chakra conditions, custom Technique/Feat browsers, Synckit sync, and weapon-attack techniques
- Buff automation: on a successful technique perform, look up a same-named buff in the `naruto-d20.technique-buffs` compendium or configured custom packs and apply/refresh it on the resolved targets, inheriting the triggering action's duration
- A one-time migration that brings a Foundry 13 / PF1e 11 world to the current data

Release 3.0 requires **Foundry 14.371+ and PF1e 12.1+**. Foundry 13 / PF1e 11 stays on 2.5.x; do not add
compatibility code for it, except where the migration reads old data.

## Development cycle

No build step. Files are ESM loaded directly by Foundry VTT from this folder.

1. Edit source files.
2. Reload the browser with `F5`. The server does not need a restart, except after a change to `module.json`.

Before each commit, all of these must pass: `npm test`, `npm run validate:imports`,
`npm run validate:compendia`, `npm run validate:manifest`, `npm run lint:js`, `npm run lint:css`.

- Tests use `node:test` with fakes of Foundry and PF1e from `tests/support/`. They do not prove how PF1e
  behaves: check anything that touches its API in Foundry too (`docs/manual-qa.md`).
- Foundry rewrites files under `packs/` whenever a world is open. Close the world and restore them before
  committing, unless `npm run pack:all` wrote them.
- Never open a Foundry 13 world in v14. Work on a copy (`docs/world-migration-v3.md`).

## Branch merge policy

| Branch | Versions | Foundry / PF1e | Tags |
|---|---|---|---|
| `2.x` | 2.x | 13 / 11.11 | `v2.*` |
| `master` | 3.x | 14 / 12.1 | `v3.*` |

This checkout is the **`master`** line.

- Create feature branches off `master` and open pull requests against `master`.
- Always merge into `master` using **squash merge**, then delete the merged branch afterward.
- Never merge `2.x` into `master` or the reverse: the PF1e APIs differ. To bring a fix over, use
  `git cherry-pick -x <commit>` on a new branch, adapt it to this line's API, and open a separate pull request.

## PF1e version pinning — IMPORTANT

The module targets **PF1e 12.1**. Its API changed almost everywhere since 11.11, so older notes, plans and
examples are often wrong.

| Source | What it is | Trust for 12.1 |
|---|---|---|
| `../foundryvtt-pathfinder1-v12.1/` (unbuilt source next to this module, `public/system.json` = 12.1; local, not in this repo) | Per-module source for exactly this version. | ✅ **Ground truth** for API facts. |
| `../../systems/pf1/` (installed system) | The built bundle Foundry loads. | ⚠️ Runtime only. Read the source instead. |
| Online TypeDoc, help pages, context7 | Track other versions. | ⚠️ Concepts only. The source wins on any conflict. |

If the source folder is missing, get the 12.1 tag of
`gitlab.com/foundryvtt_pathfinder1e/foundryvtt-pathfinder1`.

**Before referencing any `pf1.*` global, `CONFIG.PF1.*` key, `system.*` field, hook or `"PF1.*"` i18n key,
check it in that source.** If you have the local `pf1e-api-check` skill (`.claude/skills/pf1e-api-check/`,
gitignored), use it: it keeps the facts already verified.

Facts that are easy to get wrong:
- Hooks have dotted names (`pf1.init`, `pf1.action.init`). The old `pf1PostInit` style still fires with a
  deprecation warning; do not use it.
- `system.actions`, `system.changes`, `system.contextNotes` and `system.scriptCalls` are **records keyed by
  ID**, not arrays. `item.actions` and `item.changes` are collections.
- Skills are **items** (`type: "skill"`), found by `system.identifier`. IDs are words: `perception`,
  `knowledge.arcana`, `athletics`, not `per`, `kar`, `ath`.
- Classes: `pf1.models.components.Change` and `.Action`, `pf1.documents.ItemPF`,
  `pf1.applications.actor.CharacterSheetPF`, `pf1.applications.item.abstract.ActionItemSheetPF`.
- i18n keys are nested: `PF1.Changes.many`, not `PF1.Changes`.
- Rolls return `{ roll, message }`, or nothing when cancelled.
- Data converted from v11 but not saved sits in `system._pending`, and PF1e refuses other `system` updates until
  it is saved.

## Application class — V2

New windows extend `foundry.applications.api.HandlebarsApplicationMixin(ApplicationV2)`, and questions to
the user go through `askDialog` (`scripts/ui/dialogs.mjs`), which wraps `DialogV2`. PF1e's own sheets and
windows are V2.

The two compendium browsers (`features/techniques/browser.mjs`, `ui/feat-browser.mjs`) extend PF1e's own
`CompendiumBrowser` through the factories in `ui/browser-shared.mjs`, limited to one pack each. Do not add V1
windows.

## Hook lifecycle (execution order)

The numbered comments in `scripts/main.mjs` are authoritative. The sequence matters because PF1e's data pipeline has hard dependencies:

| Hook | What we do |
|------|-----------|
| `init` [1] | Register `TechniqueDataModel` and `TechniqueItemSheet`, preload templates, register settings |
| `pf1.register.DamageTypes`, `pf1.register.Conditions` [2] | Register Earth/Water/Wind/Holy and the chakra conditions |
| `pf1.init` [3] | PF1e workarounds, buff targets, bonus types, weapon config, skill presets, script-call categories, technique DC / range / roll data. No i18n yet |
| `i18nInit` [4] | Order the buff targets by localized label |
| `setup` [5] | Chakra tab, sheet additions, browsers, chat menus and automation hooks; then the public API |
| `pf1.actor.prepareBaseData` [6] | Init the flag schema on the actor and reset computed fields to 0, so the changes engine writes onto a clean slate |
| `pf1.change.targets` [7] | Map buff target keys (`chakraPool`, `learnCkc`, …) to their flag paths |
| `pf1.actor.prepareDerivedData` [8] | Compute all totals (chakra max, learn checks, elemental resistance) after the changes engine ran |
| `preCreateActor` [9] | Seed default flag values (`actionPoints`, `reputation`, `wealth`, `eps`) on new actors |
| `pf1.ready` [10] | One-time world migrations, active GM only, after PF1e's own migration |
| `pf1.rest.configure` / `pf1.rest` [11] | Add chakra recovery to PF1e's rest batch / rest unlinked tokens and re-evaluate Chakra conditions |

`pf1.init`, `i18nInit` and `setup` run their steps through `runSteps` (`core/run-steps.mjs`): a step that throws is
logged by name and the others still run. Add new registrations as steps there.

## Architecture

### Source tree

```
scripts/
  main.mjs                    # Hook orchestrator
  core/
    constants.mjs             # MODULE_ID, TECHNIQUE_ITEM_TYPE, MAIN_DISCIPLINES
    flag-paths.mjs            # Flag-path builders + BUFF_TARGETS
    change-targets.mjs        # pf1.change.targets handler
    pf1-config.mjs            # Buff targets, bonus types, weapon types, script-call categories
    pf1-functions.mjs         # PF1e functions the module changes; warns the GM if one is gone
    pf1-workarounds.mjs       # Fixes for PF1e 12.1 bugs; each says when it can be removed
    run-steps.mjs             # Isolated registration steps
    public-api.mjs            # buildPublicApi — game.modules.get(MODULE_ID).api
  lifecycle/                  # One file per hook group: init, pf1-init, setup, actor-data,
                              # actor-create, ready, rest
  migrations/                 # index (runModuleMigrations), skills, techniques, verify
  features/
    techniques/               # model, sheet (+ sheet-context, sheet-form), use, learn, master,
                              # training-attempt (the sequence both share),
                              # browser, list, header, save-dc, range, rolldata, sync, sync-app,
                              # weapon-attack*, source-conversion, dispel/defensive/skill checks,
                              # action-use-adjustments, action-ids, defaults, queries
    chakra/                   # ledger (all chakra changes), damage, conditions,
                              # rest-recovery (pure), tap-reserves,
                              # tap-reserves-dc, bonus-sources (buildLearnCheckBreakdown)
    actor-stats/              # character-level, derived-data, skills (NARUTO_SKILLS), summary-stats
    automation/
      buffs/                  # application (compendium lookup + apply/refresh), condition-benefits
      combat/                 # attack-no-maneuver, charge-defense, damage-transform, effective-size,
                              # melee-damage-scope, speed-rank-attack, strength-rank-combat
      maintenance/            # buffs, element-damage, turn-maintenance (runs upkeep each turn),
                              # upkeep-clock (when it is due), upkeep (asks, waives, charges)
      occupations/            # grants (auto-apply / auto-revert occupation feats)
      ranks/                  # buffs, effective-level, roll-injection, rolldata
      training/               # weight-carry
    chat/                     # d20-check (rollD20Check), rerolls, visibility
  ui/
    actor-sheet-parts.mjs     # onActorSheetPart — listeners per redrawn sheet part
    item-sheet-parts.mjs      # addToItemSheetPart — module markup on PF1e item sheets
    chakra-tab.mjs            # Chakra part/tab + "Sync Techniques" window control
    keep-typed-text.mjs       # Text being typed in our fields survives a sheet redraw
    learn-checks.mjs          # Learn check rolls and breakdown tooltips
    dialogs.mjs               # askDialog, openActorWindow
    browser-shared.mjs, feat-browser.mjs, feat-list.mjs
    rank-grant-config.mjs, wealth-dc-config.mjs, occupation-selector.mjs
  data/                       # damage-types, skill-ids (v11 → v12), training-progression,
                              # training-weights, maintenance-migration, hp-cost, item-grants
  automation/                 # feat-grants, technique-empower
  utils/drag-drop.mjs         # resolveDroppedItem
  dev/                        # check-imports (validate:imports), convert-packs, v11-ids
templates/                    # actor/, apps/, chat/, item/ (item/technique-sheet/ holds the sheet's parts)
styles/                       # CSS split by UI area; listed in module.json
tests/                        # node:test; support/ has the fakes, fixtures/v11/ real 11.11 data
tools/                        # Pack transforms, validators, compare-compendia, compare-worlds
```

`tools/`, `tests/` and `docs/` are not part of the released `module.zip`.

Anchor invariants:
- `NARUTO_SKILLS` (in `features/actor-stats/skills.mjs`) is the canonical map of discipline keys → `{label, ability, discipline}`. `LEARN_KEYS` derives from it.
- `BUFF_TARGETS` (in `core/flag-paths.mjs`) is the canonical mapping `targetName → {label, path, …}`. A new buff-targetable resource is one entry there, plus its reset to 0 in `prepareBaseActorData`.
- Flag-path strings are only built in `core/flag-paths.mjs` — call sites import the builders/constants, never concatenate `"naruto-d20"` themselves.
- A technique's action IDs never change: macros and chat cards point at them.
- The public API (`docs/public-api.md`) is used by `naruto-d20-kaihou`. Add to it; do not break it.

### Data storage

Actor data of the module lives in flags under `flags["naruto-d20"].*`, never in the actor's `system.*`. Technique
fields live in `item.system.*` (`TechniqueDataModel`). Discipline ranks and abilities live in the skill items.

Flag schema (on `character` and `npc` actors):
```
flags["naruto-d20"].hasChakra                       # false hides the Chakra tab; missing means true
flags["naruto-d20"].chakra.pool.{value, temp, tempBonus, max, maxBonus}
flags["naruto-d20"].chakra.reserve.{value, max, maxBonus}
flags["naruto-d20"].chakra.tapReserves.buffBonus
flags["naruto-d20"].chakra.nature.{primary, secondary[]}
flags["naruto-d20"].learn.{ckc,gnj,nin,tai,fui}.{miscBonus, base, abilityMod, synergyBonus, total,
                                                 conditional, buffBonus, rankBonus, attemptsBonus,
                                                 performThresholdBonus}
flags["naruto-d20"].techniqueDC.{all,ckc,gnj,nin,tai,fui}.buffBonus
flags["naruto-d20"].learning.currentTechniqueId, .mastery.currentTechniqueId
flags["naruto-d20"].conditions.{appliedFatigued, appliedExhausted, depletionActive, lowReserveFatiguePending}
flags["naruto-d20"].{actionPoints, reputation, wealth, eps}
```

`maxBonus`, `tempBonus`, `buffBonus`, `rankBonus`, `attemptsBonus` and `performThresholdBonus` are the write
targets of PF1e's changes engine. They are reset in `prepareBaseActorData`, written by the engine, then read.
PF1e 12.1 only prepares override slots for its own targets, so `ensureChangeOverride` creates ours.

On items: `wealthDc` on physical items, `sourceId`, `maintenanceBuff` and `stanceSourceTechniqueId` on applied buffs.

### Technique item (`TechniqueDataModel`)

`scripts/features/techniques/model.mjs`. `createTechniqueDataModel()` extends PF1e's
`pf1.models.item.abstract.ActionItemModel`, so actions, changes, notes, links and uses come from PF1e. It is a
factory because `pf1` does not exist when the file loads. Derived stats (`learnDC`, `performDC`, `successes`,
`skillThreshold`, …) come from the `derived` getter (`computeTechniqueDerived`) — never store them.

- `migrateData` converts v11 lists to records before PF1e sees them, keeping each row's `_id`
  (`source-conversion.mjs`). PF1e's own conversion would assign random IDs on every load.
- The model's `use()` routes to `performTechnique`. That function must not call `item.use()`, which comes back
  to the model.
- `createTechniqueItemSheet()` extends PF1e's `ActionItemSheetPF` and adds the header, sidebar, details and
  automation parts.
- DC, range, damage multiplier and training weight are prototype patches, because PF1e has no hook for them.
- `@cl` and `@strRankLevel` come from the `pf1.rollData` hook (`rolldata.mjs`).

### Actor sheet UI

`registerChakraTab` adds a `chakra` part and tab to `CharacterSheetPF`, `NPCSheetPF` and `NPCLiteSheetPF`. Each
class gets its own copy of `PARTS` and `TABS`, because PF1e shares those objects through inheritance. It must run in
`setup`, before the first sheet opens.

An ApplicationV2 sheet can redraw one part at a time, and a redrawn part is a new element:
- Bind listeners with `onActorSheetPart(partId, callback)`, never on the whole sheet.
- Add fields to PF1e's parts while they are drawn (`addToItemSheetPart`, `registerSummaryStats`), not in a
  render hook: Foundry restores focus before that hook runs.

Listeners live in `ui/learn-checks.mjs`, `features/techniques/list.mjs` and `features/chakra/tap-reserves.mjs`.

**Learn check rolls** go through `rollD20Check` (`features/chat/d20-check.mjs`), which shows PF1e's roll dialog and
then calls `pf1.dice.d20Roll()`. Parts are labeled strings — `"5[Character Level]"`, `"3[Wis]"` — which give
the PF1e-style breakdown. Rolls and tooltips both use `buildLearnCheckBreakdown`
(`features/chakra/bonus-sources.mjs`), so one edit changes both.

**Tooltips** use `data-naruto-tooltip` (not `data-tooltip`), to avoid PF1e's own handler, and the module's
`templates/actor/tooltip.hbs`.

### Buff automation (`features/automation/buffs/application.mjs`)

Triggered at the tail of `performTechnique()` (`features/techniques/use.mjs`) **only after** the perform check
succeeds, PF1e accepts the action and chakra has been deducted — failures, refusals and cancellations never trigger
a buff. The flow is:

1. Gate: skip unless the world setting `automaticBuffs` is on **and** the technique's `item.system.automation.enabled` is true. `buffTargetFiltering = "off"` also short-circuits the pipeline.
2. Maintenance techniques (stances, upkeep) branch to `applyModeBuff` / `applyUpkeepBuff`.
3. Lookup: `findBuffByName(item.name)` scans `naruto-d20.technique-buffs` plus the packs in the `customBuffCompendia` setting (comma-separated), and world items if `includeWorldBuffs` is on. Exact names win over `"Name (..."` variants, and compendiums win over world items. No match logs a warning and stops.
4. Targets: `item.system.automation.targetMode` is `"self"` (caster), `"selected"` (`game.user.targets`) or `"auto"` (personal/you/stance techniques → caster, others → selected targets). No target, or a target the user does not own, shows a warning.
5. Duration: copied from the triggering action. `inst` / `perm` / `seeText` / missing leave the buff's own duration.
6. Apply: `applyBuffToTarget` matches by `flags["naruto-d20"].sourceId === buffDoc.uuid`. An existing buff is refreshed in place; a new one is created active with that flag.

The `sourceId` flag is the identity key — a target carries one instance per source UUID.

### Skills

The disciplines and Athletics are skill items in the `naruto-d20.skills` pack. `registerSkillPresets` offers the
"Naruto D20" presets in PF1e's skill settings, and the migration adds the pack to the `pf1.skills` setting of existing
worlds. The governing ability is read back from `actor.system.skills[key].ability`, falling back to
`NARUTO_SKILLS`.

### World migration (`scripts/migrations/`)

`runModuleMigrations` runs on `pf1.ready`, after PF1e's own migration. The version is stored in the
`migrationVersion` setting **only** when nothing failed and no document is left pending, so an interrupted run
continues on the next load. It must stay safe to repeat. Conversion logic is pure and tested with v11 fixtures.

`core/pf1-workarounds.mjs` prevents data loss in PF1e's migration (skill cache, criticals, custom skills). It only works
if the module is active the first time the world opens in v14.

`tools/compare-worlds.mjs` compares a v13 world with its migrated copy; run it after changing a migration.

## Docs

`docs/README.md` lists the reference documents. Those marked there as historical, and everything in
`docs/superpowers/`, describe the code as it was when they were written.

| Doc | Purpose |
|---|---|
| [`docs/manual-qa.md`](docs/manual-qa.md) | Manual QA checklist by feature — run before a release or large PR |
| [`docs/world-migration-v3.md`](docs/world-migration-v3.md) | Bringing a Foundry 13 world to v14 |
| [`docs/compendium-source-packing.md`](docs/compendium-source-packing.md) | Source JSON ↔ packed LevelDB workflow (`npm run pack` / `npm run unpack`) |
| [`docs/pf1-buff-changes-reference.md`](docs/pf1-buff-changes-reference.md) | PF1e buff *changes* reference for authoring technique automation |

Per-feature implementation notes live in `dev-notes/`, which is **gitignored / local-only** and mostly describes 2.x.

## Key references

- [Foundry API Docs](https://foundryvtt.com/api/)
- [PF1e API Docs](https://foundryvtt_pathfinder1e.gitlab.io/foundryvtt-pathfinder1/)
