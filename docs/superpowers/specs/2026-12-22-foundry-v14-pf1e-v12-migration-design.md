# Migration to Foundry v14 / PF1e v12 (naruto-d20 3.0) - Design Spec

**Date:** 2026-12-22
**Status:** implemented (phases 1 to 7); not published
**Verified against:** source of Foundry 14.371 and PF1e 12.1. The module has not been run on v14 yet.

## Intent

PF1e v12 replaced the data shapes, skill storage and sheets this module patches. On v12 the
module fails, often without an error. Release 3.0 makes it work again and moves it onto native
PF1e/Foundry extension points, so later system updates break less.

## Goals

- Every feature of 2.5.1 works on Foundry 14.371+ and PF1e 12.1+.
- Existing worlds upgrade without losing techniques, ranks, chakra, learning progress or buffs.
- Replace prototype patches and V1 sheets where PF1e now has an extension point.

## Non-goals

- Foundry v13 / PF1e v11 support. Those users stay on 2.5.x.
- New rules or features.
- Rewriting the two compendium browsers (3.1). They stay on Application V1, which works until v16.
- `naruto-d20-kaihou`. It is the next project, with its own audit and design.

## Anti-goals

- A world that looks migrated while some of its data is not.
- Chakra, ranks or bonuses that silently become zero.

## Decisions

| # | Decision | Decided by |
|---|---|---|
| 1 | 3.0 supports only v14 / PF1e v12 | user |
| 2 | Native model, sheets and skills now; browsers later | user |
| 3 | kaihou follows as a separate project; keep our public API stable | user |
| 4 | `ath` becomes PF1e's native `athletics` | user |
| 5 | Everything marked *(call)* below | builder, open to correction |

## Approaches considered

1. **Native rewrite of model, sheets and skills (chosen).** These parts must be rewritten anyway,
   and PF1e's base classes remove much of our code. More change in one release.
2. **Like-for-like port, native later.** Smaller first step, but the V1 sheet and array model would
   be ported and then thrown away.
3. **One codebase for v11 and v12.** Rejected: needs two data models, two sheets and two pack sets.

## Design

### 1. Foundation

- `module.json`: core minimum 14.371, verified 14; pf1 minimum 12.1. Version 3.0.0 at release.
- Move from the deprecated `pf1*` hooks to the v12 names:
  - `pf1.init`, `pf1.actor.prepareBaseData`, `pf1.actor.prepareDerivedData`
  - `pf1.rollData`, `pf1.action.*`, `pf1.roll.skill.configure`
  - `pf1.register.DamageTypes`, `pf1.register.Conditions`
- Registration steps in `pf1.init` run in isolation *(call)*: one failure is logged by name and does
  not stop the others.
- Rest: add chakra recovery to the `operations` of `pf1.rest.configure`, in the same batch as
  PF1e's own update.
- Buff targets: PF1e 12.1 only creates `actor.changeOverrides` entries for its own targets, so ours
  are skipped. Our `pf1.change.targets` handler creates the missing entry in PF1e's shape. Keep
  this in one function so it can be removed if PF1e fixes it.

### 2. Skills

- New pack `naruto-d20.skills`, type `skill`, identifiers `ckc`, `fui`, `gnj`, `nin`, `tai`, plus a copy
  of PF1e's `athletics` (the PF1e original lives only in its consolidated pack).
- Register skill presets "Naruto D20" and "Naruto D20 + Background" in `pf1.config.skillPresets`.
- Existing worlds: append our pack to the `pf1.skills` setting once; leave other choices alone.
- `NARUTO_SKILLS` stays the canonical map for the five disciplines. `ath` leaves it.
- Discipline ability is read from the skill item. Learn totals stay in actor flags.

### 3. Technique model

- `TechniqueDataModel` extends `pf1.models.item.abstract.ActionItemModel`. Keep all Naruto fields
  and their names, including `subtype`, which is separate from PF1e's `subType`.
- Extend `links` with `prerequisites` (with `minimumMastery`). Keep `active` as the changes toggle.
- Override `getDescription` / `getChatData` instead of patching `ItemPF`.
- Implement `use()` on the model. This replaces the `ItemPF.use` patch. It must not call
  `item.use()`, which delegates back to the model.
- Convert `actions`, `changes` and `scriptCalls` arrays to records in our own `migrateData`, before
  calling the base class, and keep each row's `_id`. PF1e's conversion assigns new random IDs every
  time unsaved data is loaded. Mark the data pending exactly as PF1e does.
- `@cl` and rank data come from the `pf1.rollData` hook.
- These remain patches, because no hook was found: DC, range, training weight, damage multiplier.

### 4. Using a technique

- Read roll results as `{ roll, message }`. A missing roll is a cancellation, never a total of 0.
- Read denied use from `error`. No chakra is spent when the action is refused.
- Order stays: check, chakra, action, buffs. Only a successful perform applies buffs.
- `attemptLearnTechnique` / `attemptMasterTechnique` keep returning an object whose `message` is the
  ChatMessage, because kaihou reads `result.message.id`.

### 5. World migration

Runs on `pf1.ready`, which fires after PF1e's own migration. Active GM only.

1. **Techniques** (world items, actors, unlinked tokens, world packs). PF1e ignores module item
   types, and its base model blocks `system` updates until pending data is saved. We save the
   converted `system` as a full replacement. Technique action IDs must not change, so existing
   macros and chat cards still point at the right action. Other item types get new action IDs from
   PF1e; no code in this module stores those.
2. **Skills.** Rename PF1e's converted items (`ckc`, `nin`...) and set icon and ability. Turn `ath`
   into `athletics`, keeping ranks; if both exist, keep the higher rank *(call)*. Add missing
   discipline skills to characters and NPCs that have chakra *(call)*.
3. **Changes.** Convert `skill.ath` targets to `skill.athletics`.
4. **Verification.** Count documents that still hold pending data, including PF1e's own. If any
   remain, do not record our version; show the GM a permanent warning with the count and log names.

The migration is safe to repeat, records its own version setting, and continues past a failing
document. The `kaihou` copy proves the need for step 4: PF1e marked it 12.1 with 155 of 156 actors
still in the old format (cause under Risks).

### 6. Compendia

- Convert the seven packs of PF1e types with PF1e's own migration in a dev world, with legacy IDs
  enabled. Convert techniques with our migration. Then unpack into `packs/_source` *(call)*.
- Convert `skill.ath`, and fix Great Fortitude, Iron Will, Lightning Reflexes and Headstrong
  (`sav.fort/will/ref` to `fort/will/ref`).
- Extend `validate:compendia` to reject array-shaped `actions`/`changes`/`scriptCalls`, old skill IDs
  and leftover `_pending`.
- Document IDs, technique action IDs and per-pack counts must match before and after.

### 7. Interface

- **Chakra tab:** a `chakra` part and tab added to both the character and NPC sheet classes. Same
  content and look as today. Hidden when `hasChakra` is false.
- **Hero Statistics:** inserted in the Summary part on render.
- **Synckit:** a window control on the actor sheet.
- **Has Chakra:** in PF1e's new character settings window.
- **Technique sheet:** extends `ActionItemSheetPF`. PF1e provides changes, script calls, notes, links
  and actions; we add details, learning and automation. PF1e's look replaces our custom chrome.
- **Naruto Rank / Wealth DC:** injected with plain DOM or PF1e's sidebar fields.
- Tooltips use a template owned by the module. Missing `PF1.*` strings move to `NarutoD20.*`.
- Our dialogs move to `DialogV2`. Tap Reserves and Synckit move to ApplicationV2.

### 8. Combat and automation

Port to the v12 action model: damage types as sets, area templates, `messageData`, DR/ER without
`operator`, buffs created with record-shaped data. Rank bonuses must resolve roll data through the
item document so `pf1.rollData` runs. Verify each automation in Foundry: weapon attacks, combos,
charge penalty, upkeep, conditions, occupations, dispel, empower, damage transform.

## Order and proof

| Phase | Done when |
|---|---|
| 1. Foundation and skills | World loads with no module errors; a buff changes chakra max; rest restores chakra |
| 2. Model and use | Old technique data opens with its actions; perform succeeds, fails and is refused correctly |
| 3. Compendia | Counts and IDs match; validator passes; a dragged item has no pending data |
| 4. Interface | Both sheets and the technique sheet work, including as a player without GM rights |
| 5. Combat and automation | Updated `docs/manual-qa.md` passes |
| 6. World trial | Fresh kaihou copy: 0 pending documents; ranks, chakra and technique counts match v13 |
| 7. Docs and release | `CLAUDE.md`, `AGENTS.md`, README and the API-check references describe v12/v14 |

- Conversion logic is pure and unit-tested with real 11.11 data as fixtures. The existing mocks do
  not prove v12 behaviour, so each phase also needs a check in Foundry.
- Work happens on a feature branch off `master`. `master` stays releasable as 2.5.x until 3.0 is
  complete *(call)*.
- Test only in a disposable world and in a copy of kaihou. Never open the v13 original in v14.

## Risks

- **PF1e 12.1 is new.** Keep workarounds isolated and named after the behaviour they cover.
- **PF1e's migration failure in kaihou is a PF1e 12.1 bug (found 2026-12-22).** In worlds with
  background skills on, PF1e's migration changes its `pf1.skills` setting, which clears the skill
  cache (`settings.mjs:170`). `generateSkillCache` then returns its old promise without storing the
  result (`packs.mjs:148`), so every actor fails in `_createItemFromSkill`
  (`actor-migration.mjs:309`) and the world is still marked 12.1. `guardSkillCache` works around it
  when this module is active on the first launch. A world already marked 12.1 needs a reload and
  `pf1.migrations.world.migrate({ from: "11.11" })`.
- **Large pack diffs.** Review by automated comparison, not by eye.

## Left to the builder

File layout, helper names, CSS details, and the exact template split of the technique sheet.

## Phase 1 results (2026-12-22)

Checked in Foundry 14.371 with PF1e 12.1.

- **Copy of `kaihou` with the module on:** 156 of 156 actors migrated and nothing is pending. All
  discipline and Athletics ranks match v13, with no duplicate skills and no missing items. Every
  skill rank matches in 154 actors.
- **Lost to a PF1e bug:** custom subskills whose old ID starts with an uppercase letter fail PF1e's
  slug check and are dropped, although PF1e reports a clean migration. In `kaihou` these are
  "Ninja" (rank 1) and "Profession (Ninja)" (rank 6), on two actors. Phase 6 keeps them.
- **New worlds:** new characters get the six skills whether PF1e's Campaign Setup was discarded or
  saved with "core" before the module was enabled. With the module already on, that window starts
  on our preset. Chakra buffs, rest (actor and unlinked token), damage types and conditions work.
- **After the review fixes, on another fresh copy of `kaihou`:** all 390 stored disciplines match v13
  in rank, ability, armor check penalty, training requirement and name. Class skills match on all
  382 items that have them, including the 6 that listed `ath`.
- **PF1e bug found, not ours:** when an unlinked token rests, PF1e 12.1 heals its base actor instead
  of the token. Chakra recovers on the token, as intended.
- **First launch:** Foundry disables only modules that are not marked compatible with v14, so
  `naruto-d20` stays on for PF1e's migration. Safe configuration turns it off and brings back the
  actor failures.
- **Still broken, by design:** the chakra tab, the synckit header button and the chat resistance
  pill, until their phases.
- **For phase 2:** the class items in `packs/classes` need an identifier (phase 2 found that PF1e stores it in
  `system.tag`), and may list `ath`; check training weight capacity once techniques work.

## Phase 2 results (2026-12-22)

Checked in Foundry 14.371 with PF1e 12.1, on two fresh copies of `kaihou`.

- **Data:** all 1,420 stored techniques (1,382 in actors, 30 in tokens, 8 in the world) match v13 in
  action IDs (1,417), learning (1,235 learned), mastery (111), prerequisites (41), rank, chakra cost,
  change IDs and flags. Nothing is pending in 20,631 documents.
- **Interrupted migration:** the GM reloaded with 894 techniques still unsaved. The next load finished
  the work.
- **Use:** success spends chakra; failure, a closed dialog and a PF1e refusal do not. A player without
  GM rights used their own technique. A technique without actions shows a warning and spends nothing.
- **Learning, mastery and Tap Reserves** work and post their cards.
- **Training weights:** 25 lb are ignored while a strength rank is learned, and count again when not.
- **Phase 1 leftovers:** both skill tabs are filled. A hurt unlinked token heals itself, and its base
  actor does not change.
- **Imported techniques:** a technique inside an imported actor is never created or migrated on its
  own, so PF1e refused every edit to it. Its first edit now saves the conversion too. Until someone
  edits it, it stays in v11 form in the database, where it still reads correctly.
- **Known gaps:** rank mastery's daily free use is not offered until the first rest (older than this
  work). Resting an unlinked token can end without PF1e's "rested" message. A world whose maintenance
  migration never reached version 2 still copies inherited maintenance techniques into its tokens.
- **Until phase 4:** do not edit techniques in the old sheet. It saves actions as a list.
- **For phase 3:** 103 of the 105 classes have no `system.tag`. PF1e derives one from the name on
  each item, but skips the class in its own class list and warns on every load.

## Phase 3 results (2026-12-22)

Checked in Foundry 14.371 with PF1e 12.1.

- **Data:** the nine packs hold the same 2,129 documents, with the same IDs, names, formulas, targets,
  texts, flags and links. Nothing is pending. `tools/compare-compendia.mjs` lists no difference that
  the conversion does not explain.
- **Restored by hand, because PF1e 12.1 loses them:** the ×3/×4 criticals of 13 weapons (it drops a
  multiplier stored without `critRange`) and the energy resistance text of 7 swarms (it was cut up
  into "2" and "0"; the sheet now shows the full text followed by a 0).
- **Found by the final review:** three weapons relied on v11 filling a missing category with "simple".
  v12 uses "misc", which nobody is proficient with. They now say "simple", and the validator requires
  a category. Weapons on `kaihou` characters already store theirs.
- **Gone for good:** PF1e v12 does not store a change's `flavor`. The short Japanese labels on 53 buffs
  are lost, and roll breakdowns show the full item name.
- **In a new world:** one item from each pack dropped on a character, and a swarm on a scene, were
  complete and accepted edits. Class skills, the four save feats and the Athletics buffs work. The
  console no longer shows "lacks an identifier" or "Failed data migration" for our packs.
- **In a copy of `kaihou`:** all 525 technique links to the compendium resolve, and the tags of the
  208 classes that have a compendium counterpart match. Synckit reported 1,366 of 1,382 techniques as
  out of date because of empty keys; now it reports 434, all with different content.
- **Found, not fixed:** 8 weapons already on `kaihou` characters (seven ×3, one ×4) lose their
  multiplier when PF1e migrates the world, for the same `critRange` reason. The compendium fix does
  not reach them. Phase 6 must restore them.
- **Still as before:** the 16 training weights have 13-character IDs, so they cannot be edited inside
  the compendium and their copies do not record where they came from.
- **For phase 5:** occupation flags still use v11 skill keys, and applying one writes `classSkills` as
  an object.

## Phase 4 results (2026-12-22)

Checked in Foundry 14.371 with PF1e 12.1, in a new world and in a fresh copy of `kaihou`, as GM and as
a player without GM rights.

- **Actor sheets:** all 156 sheets of the `kaihou` copy open. The 147 NPCs and 8 characters have the
  Chakra tab with every technique listed (1,383); the vehicle does not. NPC Lite has the tab too. Loot,
  trap and haunt sheets do not. An observer gets only the search field.
- **As a player:** learn, train mastery, use, Tap Reserves, edit an own technique, search, filter,
  duplicate, delete, drag from the compendium, buy with empathy and Synckit work, with no console
  errors from the module. Editing keeps action IDs.
- **Side by side with v13 (2.5.1):** the same character shows the same numbers and the same content.
  Synckit moved to the window menu. The technique sheet gains PF1e's Changes tab, limited uses and notes.
- **Look:** light and dark themes and pt-BR checked. A few labels are fixed in English, as in v13.
- **Fixed on the way:** closing the first stance-mode choice deleted the technique. Version 2.5.1 has the
  same bug.
- **Still broken, for phase 5:** a technique that attacks with a real weapon fails after the dialogs: no
  card, no chakra spent. Rank and stance buffs that grant temporary chakra fail as well.
- **Not checked:** chakra and HP upkeep prompts as a player, changing a technique's image or content
  source, and saving a formula typed in PF1e's change editor.

## Phase 5 results (2026-12-22)

Checked in Foundry 14.371 with PF1e 12.1, in a new world as a player without GM rights, and in a fresh
copy of `kaihou` next to 2.5.1 on v13.

- **QA script:** `docs/manual-qa.md` now describes v14, and the whole script passes in a new world.
  Phase 4's open checks pass too: technique image, content source, and a formula typed in the change
  editor.
- **Same numbers as v13:** five `kaihou` characters used every learned technique with fixed dice, with
  up to three weapons each: 308 uses, 125 of them with rolls. Chakra, HP, buffs, attack and damage
  totals match. The differences below are the only ones.
- **Found by that comparison:** a purely ranged technique rolled Strength damage at ×0.5 and lost the
  strength rank bonus, because PF1e's attack dialog has no "inherit" entry for ranged attacks. Fixed.
  A ranged weapon with Strength damage gets ×0.5 on both versions.
- **Found by the final review:** on Foundry 14 any update of the actor makes PF1e fill its live actions
  again, so changing HP while the attack dialog was open dropped the technique's damage and save, with
  the chakra still spent. Fixed, and checked live with three techniques. A technique that replaces the
  weapon's damage also uses ×1 Strength again, as in 2.5.1.
- **Different because of PF1e 12.1:** Helpless, Dying and Unconscious no longer lower Dexterity to 0.
  Without those conditions the affected character matches v13 in all 61 uses.
- **Different on purpose:** the carrying multiplier of the strength rank counts once. Version 2.5.1 added
  it once per active strength rank buff, so a character with a paid and a temporary rank carries less
  now. Migrated Athletics has the armor check penalty (decided in phase 1).
- **PF1e 12.1 bugs, not ours:** a weapon's manual extra attacks lose their bonus (restored only for
  technique attacks); the content source window logs an error when it redraws, also on PF1e items; roll
  data fails while a combat exists but was not started.
- **Kept from v13:** renewing an active buff rewrites its duration but does not restart its clock, and the
  5 free rounds of mastery last one interval.
- **Left for 3.1:** Foundry warns that the two compendium browsers use its old window class.

## Phase 6 results (2026-12-23)

Checked by migrating fresh copies of `kaihou` in Foundry 14.371 with PF1e 12.1. The v13 original was
only read, and its files are byte for byte the same.

- **Nothing pending, nothing lost:** `tools/compare-worlds.mjs` finds 0 unexplained differences in
  actors, items, actions, effects and what tokens change on their actor. It prints what it does not
  check: world compendiums and, beyond their names, scenes, macros, tables and chat.
- **Interrupted migration:** a copy reloaded once during PF1e's part and once during ours ends the same.
- **Played as a player without GM rights:** sheet, a technique with its buff, an attack technique, a
  ×3 critical and a rest work. All 14 scenes with unlinked tokens open, and so do those tokens' sheets.
- **PF1e 12.1 losses the module now prevents**, on the first launch and only on v11 data:
  - An attack without a stored threat range could no longer crit: 152 attacks on actors, and 25 in
    18 weapons of our compendium.
  - A custom skill or subskill whose ID is not a slug was dropped. Its bonuses follow the new ID; a
    formula that cites the old ID (`@skills.pro.Ninja`) does not.
  - Items of unlinked tokens kept v11 skill IDs, so their bonuses did nothing.
- **Not repaired:** a world already migrated by an earlier build. Start again from the v13 world.
- **Found by the final review:** the comparison skipped most action fields, rank-0 skills and effect
  changes. After the fix, the same copies still give 0.
- **For the real migration:** `docs/world-migration-v3.md`. The world folder must keep its name, because
  most of its images are stored by path, and two image folders outside it have to be copied.
- **Already broken in v13:** formulas with `a > b ? x : y` or `Roll(1,6)`, missing map images, and
  journal pages of a module that is not installed.

## Phase 7 results (2026-12-23)

- **Documents:** `CLAUDE.md`, `AGENTS.md`, the README and the reference documents describe Foundry 14 and
  PF1e 12.1. A temporary script checked that the paths, commands and names they cite exist. Old plans
  are marked as historical.
- **Zip:** built from a clean clone with the commands of the release workflow. It no longer carries
  `scripts/dev/`.
- **Installed without the repository:** in a separate Foundry 14.371 with PF1e 12.1 and a new world, the zip
  loads with no console errors and all nine compendiums. One entry of each was dropped (the skill, already
  on the character, asked to replace it). A technique used from the sheet spent chakra and applied its buff.
  This was a manual install: installing through the manifest can only be tested after the release.
- **Found, not fixed:** `tools/generate-prestige-classes.pl` still writes PF1e v11 data. Its document says so.
- **Found by the final review:** eight weapons used property names PF1e does not know (`reach` for `rch`), and
  six Paragon classes granted "Nin Weapon" as free text, which gives no proficiency. Both are older than
  this work. Fixed in the compendiums, and the validator now rejects them. Copies already on characters keep
  the old values.
- **After 3.0 is published**, `releases/latest` serves 3.0. Foundry 13 users need the 2.5.1 link in the README.
