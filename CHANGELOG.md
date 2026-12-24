# Changelog

## v3.2.3 - 2026-12-24

- Fixed **numbers typed on the sheet being saved wrong** (#297): if something else changed on the character while you typed in one of the module's fields, such as the Chakra Pool, the sheet lost what you had typed and could mix it with the old number (typing 12 over 53 could save 253). The text now stays in the field, and is saved when you leave it.

## v3.2.2 - 2026-12-24

- **Warning after a Pathfinder 1e update** (#290): if the system no longer has a function the module changes, the GM sees which features may not work when the world opens.
- **Temporary chakra is granted on every use** (#289): using SEI-MON KAI again while its buff was still on the sheet only renewed the buff. It now adds its 8 points to what is left.
- Fixed **strength and speed ranks ignoring changes made to the technique** (#292): the first upkeep interval and the free rounds always followed the rules' numbers, a rank set to cost HP got no buff, and one with its upkeep turned off was removed when the first charge fell due.
- Fixed **HP upkeep with a fraction** (#294): a cost such as `5 / 2` left the character with a fraction of a hit point. It is now rounded down, like chakra.

## v3.2.1 - 2026-12-24

- Fixed **upkeep when a buff is carried into the next combat** (#280): strength and speed ranks could go several rounds without charging, and gates miscounted the rounds they had left. Buffs that are already active when you update start counting again once.
- Fixed the **energy resistance of the Wind affinity** (#281): it now resists electricity. It used a damage type that Pathfinder 1e does not have.
- Fixed **NPCs without a class counting as level 0** (#283): their level is now their CR, and a CR below 1 counts as 1. They can learn techniques up to that rank, technique bonuses per level work for them, and so does the trained bonus on dispel checks. From CR 10 the sheet also offers them a secondary affinity.
- Fixed **a technique's bonuses reaching another token** (#285): with the technique's attack window open, an attack by another unlinked token of the same actor took its bonuses too.

## v3.2.0 - 2026-12-24

- Fixed **the technique sheet saying "must roll" when no check is needed** (#270): the hint did not count Adept feats, so it was wrong for a character exactly one rank short. Using the technique already worked.
- Fixed **a possible false "Out of date" in the Synckit** (#275): a technique whose attack adjustments were stored with their default values was reported as different from the compendium.
- Changed internally, with no difference in play (#272, #275): learning and mastery now run on the same code, and new technique fields take their default values from a single place.

## v3.1.3 - 2026-12-24

- Fixed **two upkeep costs on the same turn** (#266): with two gates open, only one of them took its damage.
- Fixed **upkeep options that did nothing** (#266): a chakra cost on techniques other than the strength and speed ranks, asking or waiving by mastery on a buff with a duration, asking about Chakra damage, healing without a cost, and a chakra cost written as a formula.
- Fixed **"Chakra damage" missing from the upkeep cost options** (#267): the technique's sheet showed it as `chakraDamage`, and only on techniques that already used it.
- Fixed **temporary chakra lost when a buff ended** (#263): if training or a rest had already used up what the buff gave (SEI-MON KAI), its end also took temporary chakra that came from somewhere else.
- Changed for techniques whose upkeep you configured yourself (#266): only gates leave the character fatigued when they end, "Prompt" always asks before charging, and durations in minutes or hours are counted in rounds instead of never ending. Chakra upkeep is not charged when the buff is on another character; a warning says so.

## v3.1.2 - 2026-12-24

- Fixed **changing the learning mode during a training** (#259): learning and mastery progress is now converted in the same proportion (2 of 3 becomes 12 of 18 at rank 3), and switching back before the next training roll restores the original values. It used to be misread, and saving the technique's sheet could erase part of it.
- Fixed the **training chakra of the standard rules** (#259): an attempt now costs at most one day of training, 80% of the maximum rounded down. The cost is checked before the roll, so a roll is never discarded for lack of chakra.

## v3.1.1 - 2026-12-24

- Fixed the **free rounds of rank 5** (#255): with mastery step 5, "Free Rounds" on Godan Jouryoku and Godan Kousoku now lasts 5 rounds, both when activating and when maintaining. It used to ask for chakra again on the next round.

## v3.1.0 - 2026-12-23

- The **technique and feat browsers** now use Pathfinder 1e's own browser window: sorting, grid and list views, import from the right-click menu, and a search that tolerates typos. Foundry's deprecation warning is gone.
- Opening a browser from another rank or feat section reuses the open window, with a clean search.
- Removed the **discipline filter of the feat browser**: no feat has a discipline set, so it never found anything.
- Fixed the **missing icons of 15 feats**, such as Sacred Flurry, Gearhead and several Advanced Bloodlines. Drag them again from the compendium to update a character's copy.

## v3.0.0 - 2026-12-23

**Requires Foundry 14.371+ and Pathfinder 1e 12.1+.** It does not run on Foundry 13: stay on [2.5.1](https://github.com/joel-fmjr/naruto-d20/releases/download/v2.5.1/module.json) there, and do not update the module.

### Before you update

- **Back up the world and migrate a copy.** Never open the original Foundry 13 world in v14: a migrated world cannot go back.
- **Install 3.0 before the copy is opened for the first time in v14**, and keep the module enabled in the v13 world. It works around PF1e 12.1 migration bugs that otherwise leave most actors unconverted, stop weapons from scoring criticals and drop some custom skills. A world already migrated without it has to start again from the v13 world.
- Check that your other modules have a version for v14. Foundry turns off the ones that do not.
- Follow the [migration guide](https://github.com/joel-fmjr/naruto-d20/blob/master/docs/world-migration-v3.md) (in Portuguese).

### New

- Added **world migration**: techniques and discipline skills are converted after PF1e's own migration, keeping learning, mastery and action IDs, so macros and old chat cards still work. An interrupted migration continues on the next load, and the GM is warned if anything is left unconverted.
- Added **Skills compendium**: the five disciplines and Athletics are now PF1e skill items. New characters receive them.
- Added **discipline-specific Genius Ninja feats** (#241): one variant per discipline replaces the generic feat, with +2 to learn checks and +1 Maximum Learn Rank. The Adept feats now apply their skill, DC, learning attempt and perform bonuses.
- The **technique sheet** gains PF1e's Changes tab, limited uses and notes.

### Changed

- **Sync Techniques** (Synckit) moved to the actor sheet's window menu.
- **Has Chakra** moved to PF1e's character settings window.
- Sheets, windows and dialogs use the look of PF1e 12 and Foundry 14.
- **Strength Rank carrying capacity**: the multiplier counts once. It used to be added once per active strength rank buff, so a character with a paid and a temporary rank carries less now.

### Different because of PF1e 12.1

- **Athletics** takes the armor check penalty.
- Helpless, Dying and Unconscious no longer lower Dexterity to 0.
- Roll breakdowns show a buff's full name. The short Japanese labels of 53 buffs are gone, because PF1e no longer stores them.
- Skill IDs changed (`per` is now `perception`, `ath` is `athletics`). PF1e still understands its own old IDs in formulas. Edit by hand any formula in an action, note or macro that cites `@skills.ath`, or a custom skill whose ID had spaces or capital letters: it silently loses that bonus.

### Fixed

- Fixed **first stance choice**: closing the dialog no longer deletes the technique.
- Fixed **attack dialog of techniques**: it closes as smoothly as a normal attack's, instead of freezing empty for a moment.
- Fixed **technique ranks and complexities**: 46 techniques in the compendium had a wrong rank or complexity. Sync existing actor techniques to receive the corrected values.
- Fixed **four save feats**: Great Fortitude, Iron Will, Lightning Reflexes and Headstrong now give their bonus.
- Fixed **Paragon classes**: the six classes now grant proficiency with Nin Weapons. On characters that already have one, add Nin Weapons to its weapon proficiencies.
- Fixed **weapon properties**: eight weapons, such as Naginata and Hooksword, now have the reach, trip, disarm and double properties PF1e recognizes. Drag them again from the compendium to update a character's copy.

### Known issues

- Foundry shows a deprecation warning when the technique or feat browser opens. They still work; the change is planned for 3.1.
- The manual extra attacks of a weapon lose their attack bonus in PF1e 12.1. Techniques that attack with a weapon are not affected.

## v2.5.1 - 2026-12-19

- Fixed **Speed and Strength Rank prerequisites** (#239): 28 techniques, including Kensoku: Iaiken and successive rank training techniques, now link to the required rank technique. A learned rank satisfies the link without an active buff. Sync existing actor techniques to receive the links; a GM can override the prerequisite when the rank comes from another source.

## v2.5.0 - 2026-12-19

- Added **defensive Perform checks** (#236): techniques describing defensive maneuvers or avoiding attacks roll their discipline skill with the mastery bonus, including when the usual Perform check is automatic.
- Restored **technique prerequisites** (#237): 455 descriptions now include missing requirements and 350 unambiguous technique and feat links were added, including mastery requirements. Sync existing actor techniques to receive updated links. Alternative requirements, skill ranks and abilities still need manual verification.
- Added **optional world buff search** (#233): automatic technique buffs can include world items when enabled in settings; the option is disabled by default.
- Fixed **training costs and duration** (#234): learning and mastery chakra costs round down, and training days are shown alongside blocks.
- Updated **Denjiba Totsugeki** (#235): it is now rank 7, requires Ryuutsuki and uses the base technique's charge attack; its third-step movement text and icon were also updated.

## v2.4.1 - 2026-12-19

- Added **technique learning prerequisites** (#231): learning is blocked when linked techniques or feats are missing or required mastery has not been reached. A GM can override prerequisites for an individual character's technique.
- Added prerequisite links to 121 compendium techniques (#231). Sync existing actor techniques to receive the updated links. Skill ranks, abilities, and group requirements still need manual verification.

## v2.4.0 - 2026-12-18

- Added **Symbiotic Swarms compendium** (#229): import the seven symbiotic swarm types and Hive Mother, with artwork, swarm attacks, Dokumushi poison actions and a Reflex save reminder.
- Added **swarm racial classes** (#229): joined swarm Hit Dice drive Constitution and flight speed changes. Host-dependent abilities, occupied space and Hive Mother fractional Hit Dice require manual adjustments as described on the sheets.

## v2.3.7 - 2026-12-18

- Added **discipline-specific learning rank bonuses** (#227): configure a +1 Maximum Learn Rank Change on Genius Ninja for its chosen discipline to learn techniques one rank above the character's level.

## v2.3.6 - 2026-12-12

- Added **Yuumai Garyuu automation** (#224): it rolls through the actor's unarmed attack, adding 2d6 each of piercing, sonic and fire damage (not multiplied on crits), with its Fortitude save.
- Added **Konoha Kaiganshou automation** (#224): it rolls through the actor's unarmed attack with 4d6 + 1d6 per 4 levels (max 9d6) bonus damage and its Fortitude save. Power Attack is not automated.
- Fixed **Shin Iaiken damage** (#224): added the missing bonus damage (1d6 per 2 levels, max 10d6, not multiplied on crits).
- Fixed **Hijutsu and Kinjutsu marking** (#225): 36 Hijutsu and 3 Kinjutsu clan or lost techniques, such as Mushi Dama no Jutsu, required fewer successes than they should. Copies already on actors need a synckit update.

## v2.3.5.2 - 2026-12-06

- Fixed **Meimu no Kamae icon** (#222): the technique and its stance buff now use the wind-grasp-air-2 icon.

## v2.3.5.1 - 2026-12-06

- Added **technique skill check option** (#220): a technique can roll a PF1e skill after it succeeds (rerollable with an Action Point), set from the technique sheet's automation tab. Kensei no Jutsu now rolls a Bluff check.
- Added **Meimu no Kamae stance buff** (#220): an empty permanent buff so the stance icon shows on the token; the technique no longer makes an attack roll.
- Added **Hasamiuchi automation** (#220): a melee attack through the weapon-selection flow with a +4 attack bonus and a single attack, keeping the Will save.

## v2.3.5 - 2026-12-06

- Added **Kabuto-Kakushi Dachi stance buff** (#213): the technique is now a stance (no attack roll) with self-targeted buff automation. While active, single-target melee weapon and technique attacks deal damage as though the weapon were one size larger (the dice step up, e.g. 1d8 to 2d6), without changing the actor's real size.
- Added **Daichi Shokujou no Jutsu buff** (#213): a visual buff on the token lasting 1 round per 2 levels; the technique no longer rolls damage.
- Fixed **Iwa Bakuha no Jutsu** (#213): it is now a Reflex save action, so it no longer rolls an attack or adds Strength and Strength Rank to its damage.
- Fixed **Genjutsu Kai dispel check** (#214): the trained bonus is +3 only at the maximum ranks for the character level and drops by 1 for each rank below it (nothing at 3 or more below); the total stays capped at +10.
- Added **Genjutsu Joukai automation** (#215): it rolls the dispel check with a +15 cap that grows by +2 per mastery step, and inherits Genjutsu Kai's touch range and willing-creature target.
- Added **Hari Jizou and Insutanto Ke Hari Koukennin buffs** (#216): +4 natural armor and +6 armor, with self-targeted automation.
- Added **measured templates** (#216) to Mizuame Nabara (10 ft square), Dokukiri no Jutsu (15 ft circle) and Shouheki Kushin (30 ft line, 1d6+2 rounds).
- Added **thrown weapon filter** (#216): weapon-attack techniques can list only thrown attacks. Kirigakure Shuriken no Jutsu now uses the weapon-selection flow with it.
- Fixed **Suikantsuu no Jutsu** (#216): it rolls 5d6 water damage with a Reflex save (not Fortitude) and an empower up to 11d6.
- Fixed **Mizudama no Jutsu** (#216): its damage no longer includes Strength.

## v2.3.3 - 2026-12-05

- Added **Tap Reserves swift action option** (#211): the dialog can now tap reserves as a swift action at +5 DC. The roll is now a Chakra Control skill check, with the Tap Reserves buff bonus added on top.
- Added **technique buffs** (#210): Sarutobi no Jutsu (+10 competence to Athletics/Jump), Ichiban Odori: Sakuran (+1 dodge to Defense until next turn), Kuchijouzu no Jutsu (+4 Bluff and Diplomacy for 3 rounds), Toujun no Jutsu (+1 natural armor) and Kakutou Waza (grapple and touch notes; the technique no longer makes an attack roll).
- Added **Hokojutsu: Daibutsu weapon damage** (#210): pick a melee weapon and add 1d6 per 3 levels (max 3d6) on top of its damage.
- Added **10 ft. square measured templates** (#210) to Douheki no Jutsu and Shindo no Jutsu.
- Fixed **Hiken Dachi: Yasei Kuma and Genwakudoro no Jutsu** (#210): Yasei Kuma now has its buff automation enabled with a damage bonus and grapple note, and Genwakudoro's description links the blind condition with its 1d6 duration.
- Fixed **Genjutsu Kai** (#209): it now rolls a dispel check (d20 + Chakra Control ranks, max +10) instead of asking for a Will save. A new "dispel check" automation option is available on the technique sheet.

## v2.3.2 - 2026-12-05

- Added **Suppress damage bonuses option for weapon-attack techniques** (#203): a new "Suppress all actor damage bonuses" checkbox makes the technique roll only its own damage (buffs and enhancement are dropped). The Strength Rank combat bonus still counts as Strength when the technique damage uses Strength. Enabled on Raite no Jutsu (2d6 + level, max +5) and Sixteen Hit Combo (2d6 + Str).
- Added **Lariat damage scaling** (#204): Juuryu: Risai Butsu now deals damage as one size category larger and +2 per Strength Rank (max +6). Technique formulas can use `@strRankLevel` (effective Strength Rank).
- Added **Tokage no Kawa buff** (#205): +2 natural armor, with a Fortitude context note for the -2 penalty against cold. Buff automation is now enabled on the technique.
- Added **Batafurai Ashige automation** (#207): Champuru Butterfly Kick now makes a charge unarmed attack with +4 total attack bonus and damage as one size category larger.
- Fixed **Denki Shokku buff duration** (#202): the technique action used the invalid unit `min`, so the buff showed no duration and was removed at end of turn. It now uses `minute`.
- Fixed **melee-only damage bonuses on area techniques** (#206): save, spell save and "other" technique actions (e.g. Denpo no Jutsu, Denshindou no Jutsu) no longer receive "Adjust All Melee Damage" changes such as Rapid Precision or a stance's melee damage.

## v2.3.1.2 - 2026-12-05

- Added **Rank Penalty grant mode** (#200): Speed and Strength Rank buffs can now be set to "Rank Penalty", which stacks and subtracts its Level from the effective rank (clamped 0–10). Penalty buffs never carry the rank changes themselves.

## v2.3.1.1 - 2026-10-28

- Fixed **Jump, Climb and Swim bonuses after the Athletics change** (#198): Hanten Chouyaku, Sorapo no Jutsu, Chouyaku no Jutsu and Daichouyaku no Jutsu now apply their Jump bonus to Athletics. Kyo-Mon, Shou-Mon and To-Mon Kai keep their bonus on Acrobatics (Balance/Tumble) and apply a single Athletics bonus in place of the separate Climb and Swim bonuses. Actors that already carry copies of these buffs keep the old changes until the buffs are re-applied.

## v2.3.1 - 2026-10-28

- Added **Athletics skill** (#195): new `ath` skill (Str) registered as a PF1e skill. Speed Rank jump bonus and Strength Rank action bonus now apply to Athletics instead of Acrobatics; the separate Strength Rank Climb and Swim bonuses are merged into it. Actors that already carry copies of the rank buffs keep the old changes until the buffs are re-applied.
- Fixed **Champuru Niban Sutansu - Honnou CMB bonus** (#196): the second stance no longer grants +2 CMB.

## v2.3.0 - 2026-10-07

- Fixed **Champuru Niban Sutansu - Honnou damage bonus** (#192): the stance's +2 damage bonus now targets melee damage (`mdamage`) instead of all damage rolls.
- Fixed **cone area on bullet and fang techniques** (#193): Denpo no Jutsu, Doroga no Jutsu, Enga no Jutsu, Gufuuken no Jutsu, Hyourento and Mizuteppo no longer carry a `Cone` area or cone measure template.

## v2.2.2 - 2026-09-21

- Fixed **Doryuu Jikyuu missing the Hijutsu descriptor** (#190): the technique now correctly counts toward Hijutsu-related bonuses (success modifier, learn/perform DC).
- Fixed **Learn with Empathy Points using the wrong cost** (#190): the flow reused `skillThreshold` (the Perform-check skill-rank bypass value, which subtracts 3) as the EP cost. A dedicated `empathyCost` value (without that offset) is now used for the browser, tooltip, and the actual EP deduction.

## v2.2.1 - 2026-08-13

- Added **editable action point bonus field on technique sheets** (#188): the GM · Learning and GM · Mastery grids on the technique sheet now have an editable "⚡ AP" input alongside Successes/Required/Attempts/Insight, matching the existing `actionPointBonus` schema field that was previously read-only.

## v2.2.0 - 2026-08-13

- Added **Wealth DC field on item sheets** (#186): weapon, equipment, loot, consumable, container, and implant items now have a Wealth DC field in the sheet sidebar next to Quantity/Weight/Price, reflecting narutod20's modern-d20-style economy where items carry a DC to roll/compare against the actor's Wealth hero stat instead of a gp price.
- Fixed **stance activation deleting rank maintenance buffs** (#185): activating an exclusive stance (e.g. Champuru First Stance) no longer strips KOUSOKU/JOURYOKU rank maintenance buffs — the exclusive-stance conflict filter now verifies a conflicting buff's source technique is actually a stance before treating it as a conflict.

## v2.1.0 - 2026-06-30

- Added **Denjiba Totsugeki** (#179): new technique with a charge-attack setup, encounter-use text, and mastery-based extra uses.
- Added **typed weapon-attack damage parts** (#180, #182): technique weapon-attack damage bonuses move off free-form strings onto structured typed damage rows backed by PF1e's own damage-type selector, with the sheet UI realigned to match PF1e's attack/damage row layout. Selecting a damage type on one row no longer clobbers that row's formula or any sibling rows, and a freshly added row keeps its selected type even before a formula is typed in.
- Changed **buff automation defaults for techniques without a buff counterpart** (#181): automation is now off by default on the 1612 techniques with no matching entry in the `technique-buffs` compendium, avoiding a compendium lookup on every perform for techniques that could never apply a buff. Rank techniques and the Champuru stance, which resolve their buff through runtime special-case matching (JOURYOKU/KOUSOKU rank carriers, Dexterity/Strength stance variants) instead of an exact name match, keep automation enabled.

## v2.0.0 - 2026-06-27

- Added **weapon-attack automation UI + typed model migration** (#176): techniques that delegate to one of the actor's weapon or unarmed attacks now have a first-class editor on the technique sheet's Automation tab — attack filter, damage mode, held-as, attack/damage/non-crit bonuses, an extra-attacks combo list, a BAB iteratives toggle, rare bonus suppressions, plus quick-model presets and a compact summary tag. Under the hood the configuration moves out of PF1e's generic `system.flags.dictionary` into a typed `system.weaponAttack` schema field on `TechniqueDataModel`, eliminating the dotted-key write fragility behind the "changing one field resets the sheet" bug. A single dependency-free transform migrates legacy data on document load, through the GM `ready` actor migration (maintenance version 3), inside the synckit normalizer, and across all 139 shipped compendium techniques (repacked).
- Added **quickbar use routing** (#173): technique uses can now route through the macro hotbar flow, preserving explicit action ids and bypassing the internal native-roll path where appropriate.
- Added **Juuroku Rendan weapon-selected 3-hit combo** (#174): Juuroku Rendan now behaves like Raite no Jutsu for weapon selection (unarmed-attack picker) and damage replacement, then rolls exactly 3 attacks at −5 with 2d6+Str bludgeoning in a single chat card regardless of BAB. Introduces an opt-in iteratives toggle that suppresses PF1e's BAB iterative attacks for fixed-count combos; Raite and Sangeki (iteratives left on) are unaffected.
- Fixed **Naruto range formulas** (#171): close, medium, and long ranges on Naruto techniques now resolve with Naruto's distance progression (e.g. 20 ft at level 5 instead of PF1e's 35 ft), while leaving PF1e's global spell ranges untouched.
- Fixed **combo starter and second strike automation** (#175): the combo starter now uses touch range and replace damage mode for its selected weapon attack, and Nigeki's second strike is locked to fixed extra attacks with iteratives disabled.

## v1.3.2 - 2026-06-26

- Added **buff change target category reorganization** (#168): the technique-buff automation UI and underlying data now group change targets by functional category, making large buff definitions easier to scan and configure without changing runtime behavior.
- Added **generic static empower support** (#169): compendium techniques that describe fixed-value empower scaling can now be represented with the same automation path used by dice-based empower, instead of relying on hardcoded per-technique handling. Configured **KAEN SHURIKEN (BLAZING SHURIKEN)** and **RAISHURIKEN NO JUTSU (LIGHTNING SHURIKEN TECHNIQUE)** to use the new generic setup.
- Added **Seishuku Ame Ryuu empower/template configuration**: **MABOROSHI SENBON AME** now ships with configured empower automation and its initial burst template, and **HARIKAKOU NO JUTSU** now ships with empower automation while preserving its existing burst template.

## v1.3.1 - 2026-06-25

- Added **Hachimon Tonkou learn-check handling** (#164): Hachimon Tonkou learning now rolls against the actor's best base learn discipline instead of using an unmapped discipline. The special check keeps character level, the chosen ability modifier, and manual misc bonuses, while excluding normal learn-only bonuses such as synergy, affinity conditionals, buffs, and training weights.
- Fixed **mastery check bonus scope** (#165): mastery checks now use only bonuses that apply outside learn rolls. Misc bonuses, Knowledge (arcana) synergy, and eligible training-weight bonuses still apply, while regular learn-check synergy and learn-only bonuses such as Genius Ninja are excluded.
- Fixed **training weight carry timing and legacy rank metadata** (#166): legacy KOUSOKU/JOURYOKU techniques without explicit training-weight flags now infer their rank metadata from their names, and eligible Training Weight mass is ignored during the first PF1e actor preparation on world load instead of only after an equipment update.

## v1.3.0 - 2026-06-22

- Added **generic damage transforms** (#159): techniques can now configure `automation.damageTransform` to multiply base weapon damage by a factor and/or retype it to a specific damage type (e.g. piercing). Used by the Gatotsu series to convert all weapon damage to piercing without touching the attack action directly.
- Added **Gatotsu series automation** (#161): Isshiki and Nishiki now ship with `damageTransform` (2× piercing) and the charge flag; Nishiki's activation is corrected to Full-round action; Sanshiki's full description is restored with a piercing `damageTransform` (multiplier 1) and a non-crit `2d6` extra-damage bonus; Zeroshiki switches from inline damage to the weapon-attack pattern with a `3d6` damage bonus and full empower automation (2 chakra/step, +1d6/step, maximum 7 steps → 10d6 total).
- Fixed **empower prompt skipped for weapon-attack techniques** (#162): the post-perform empower dialog was gated by a `!delegatedWeaponAttack` guard that prevented it from firing for techniques that delegate to a weapon selection (e.g. Zeroshiki). The guard is removed from the post-perform position; the pre-perform guard (which affects the perform DC) is kept.
- Fixed **delegated attack bonus duplication** (#158): techniques that delegate to a weapon attack no longer double-count the attack bonus that PF1e's action machinery already applies.

## v1.2.0 - 2026-06-21

- **Repository transferred** to `joel-fmjr/naruto-d20`: updated all manifest, download, readme, and issues URLs in `module.json` to point to the new canonical location. The old `ezioaalves/naruto-d20` URL redirects automatically.

## v1.1.2 - 2026-06-21

- Added **downtime public API** (#154): `game.modules.get("naruto-d20").api` now exposes a stable surface for external adapters (e.g. Kaihou). New helpers `listLearnable(actor)` and `listMasterable(actor)` return the filtered technique lists used by the learn/mastery flows; `TECHNIQUE_ITEM_TYPE` is also exported. Existing `attemptLearnTechnique`, `attemptMasterTechnique`, `buildLearningView`, `buildMasteryView`, and `isTechniqueEffectivelyLearned` remain available. Additive only — no existing behaviour changed.
- Refactored **scripts directory by feature domain** (#155): internal reorganisation with no behaviour change. `scripts/` is now structured as `core/` (constants, flag-paths, public API), `lifecycle/` (one file per Foundry hook group), and `features/` (code grouped by domain: techniques, chakra, actor-stats, automation, chat). Adds `npm run validate:imports` to catch broken relative ESM imports at development time.

## v1.1.1 - 2026-06-21

- Added **GODAI TAIGEKI variant automation** (#151, #152, #153): the SHODAN, NIDAN, and SANDAN elemental variants now ship fully configured with typed damage, empower scaling, and dynamic template sizing where applicable. SHODAN variants now roll their base elemental damage with a level-capped empower prompt and use a dynamic cone formula instead of a fixed size; NIDAN variants add matching damage/empower setup plus cone area and dynamic `measureTemplate`; SANDAN variants now include the same configured damage and empower automation.

## v1.1.0 - 2026-06-20

- Added **Empower automation** (#149): techniques can now be configured to let players spend extra chakra before performing to scale damage. Each empower step costs a fixed chakra amount and adds a configurable damage formula (e.g. `1d6`) with optional typed damage. A prompt fires before the Perform check when Empower raises the DC, or after for pure damage scaling. Maximum steps can be capped by a formula (e.g. `@cl`). Exposed on the technique sheet's Automation tab; three compendium techniques (RASENGAN, FIRE DRAGON BLAST, RANK ONE TECHNIQUE) ship with empower pre-configured.

## v1.0.40 - 2026-06-20

- Fixed **hero statistics pre-paint injection** (#146): the sheet now seeds hero statistics before the first paint so the actor sheet no longer flashes from empty state to populated state during render.
- Fixed **selected-attack filters for melee techniques with no descriptors**: `TODOME`, `BOUGYOWARU`, and `BUTSUKARI` now allow both melee weapon attacks and unarmed attacks when rolled through PF1e's selected attack selector, matching their "Make a melee attack" text.

## v1.0.39 - 2026-06-20

- Fixed **occupation Advanced Bloodline grants** (#145): community occupations now keep named `Advanced Bloodline (...)` choices in grantable feat options instead of downgrading them to manual instructions. Added the missing Advanced Bloodline feat source entries, expanded multi-bloodline source options into individual grantable choices, and repacked the feats, occupations, and occupations-community compendia so shipped data matches the source JSON.
- Fixed **occupation selector cancel parity** (#145): clicking the selector's explicit **Cancel** button now resolves exactly like closing the dialog with `X`, so the existing cancellation flow reliably deletes the temporary occupation item and shows the cancellation notification.

## v1.0.38 - 2026-06-20

- Renamed the visible compendium labels to drop redundant `Naruto` and `Naruto D20` prefixes from packs that already live inside the module sidebar, so the sidebar now shows `Techniques`, `Feats`, `Classes`, `Starting Occupations`, and `Occupations (Community Compendium)` instead of the longer prefixed names (#143).

## v1.0.37 - 2026-06-19

- Renamed the **Training Weights compendium pack** to `equipments` and reorganized its items under a `General Equipments > Ninja Tools` folder hierarchy (#139).
- Added **weapons compendium** (#141): four weapon categories — Simple Weapons (Quarterstaff, Throwing Spear), Nin Weapons (24 exotic shinobi weapons: Battle Wire, Battle Wire Long, Blowgun, Chakra Gauntlets, Chisa-gatana, Daikunai, Fuuma Shuriken, Garrote Wire, Hand Crossbow, Kama, Knuckle Blade, Kodachi, Kunai, Kunai Curved, Kusari-Gama, Ninja-to, Nunchaku, Shuriken, Sword-Cane, Tessen, Throwing Knife, Throwing Needle), Archaic Weapons (21 traditional weapons covering Tables 7-4/7-5), and Exotic Weapons (11 weapons from Table 7-6) — all nested under a `Weapons` folder in the equipments compendium. Registers three new proficiency types (`ninWeapons`, `archaicWeapons`, `exoticWeapons`) in `CONFIG.PF1.weaponProficiencies` and `CONFIG.PF1.weaponTypes` so PF1e's proficiency checkboxes and weapon-type labels work correctly for all new items.

## v1.0.36 - 2026-06-17

- Fixed **technique sync false positives** (#137): opening a technique and closing it without editing no longer flags it as out-of-date in Synckit. The Heal Gate automation (#119) added `heal` and `clearConditions` to the `automation.maintenance` schema without mirroring them in the synckit normalizer, so a no-op sheet open/close persisted both fields onto the embedded item while the compendium source predated them — making the content diff differ on nearly every technique. Both fields are now backfilled on both sides of the diff. A regression guard introspects the live technique schema and fails the test suite if any future `automation.maintenance` field is added without a matching normalizer default, so this class of bug cannot silently return.

## v1.0.35 - 2026-06-16

- Fixed **Speed Rank (KOUSOKU) attack bonus** (#134): the Attack bonus used the native `attack` change target, which PF1e includes in `cmb.total` — inflating CMB. It is now routed through a deferred `speedRankAttack` target (same roll-time injection pattern as `strRankCombat`) that injects into every attack roll except combat maneuvers, so weapon/natural/spell attacks keep the bonus while CMB and CMD are unaffected. The brittle negative `cmb` compensation change on KOUSOKU and SPEED RANK GRANT buffs has been removed.
- Fixed **Champuru Dexterity stance attack bonus** (#135): the +2 Attack bonus from the Champuru Dexterity mode similarly used the native `attack` target, leaking into CMB. A new generic `attackNoManeuver` deferred target was added — same injection pattern — and the Dexterity buff now points at it instead. The maneuver-detection helper (`isCombatManeuver`) is now shared in `rank-roll-injection.mjs` and reused by both speed-rank and Champuru targets.

## v1.0.34 - 2026-06-17

- Fixed **Strength Rank Combat bonus** (#132): the Combat bonus no longer inflates CMB, CMD, and Strength checks — those already receive the separate _Actions_ bonus, so the Combat value was being double-counted. It now applies **only to attack and weapon-damage rolls governed by Strength** (so a finesse weapon attacking with Dexterity gets it on damage only), is injected at roll time via a deferred `strRankCombat` buff target, and scales with the weapon's ability-damage multiplier on damage. Also removed the now-stale `cmd` compensation change from the **JOURYOKU** and **STRENGTH RANK GRANT** buffs, which would otherwise lower CMD.

## v1.0.33 - 2026-06-17

- Fixed **toggle maintenance timing** (#128): stance and upkeep techniques (Champuru, Amatsu, Kai-Mon Kai, etc.) now always prompt on the **owning actor's turn** instead of at the round boundary, which could fire on the wrong combatant's turn. Toggle-model buffs now use a permanent PF1e duration and are expired by the module's own turn-start hook. Buffs applied outside of combat lazy-initialize on the owner's first in-combat turn and charge upkeep from the turn after that.
- Fixed **Heal Gate condition clearing** (#129): fatigued and exhausted are now removed as soon as a maintenance buff is applied rather than waiting for the first upkeep tick.
- Added **Training Weights** system (#130): 16 compendium items (8 Wrist Weight tiers + 8 Ankle Weight tiers). Wearing a full matching set while below the weight's tier penalizes the effective Speed Rank (KOUSOKU) or Strength Rank (JOURYOKU) used for action rolls, and unlocks a learn bonus on eligible speed/strength techniques. Techniques with a learned JOURYOKU rank at or above a wrist weight's tier are excluded from encumbrance calculations — wrist weight penalties do not reduce carry capacity.
- Added **optional Chakra tab** (#131): a "Has Chakra" checkbox in the actor Settings tab controls whether a character uses chakra. When disabled, the Chakra tab is hidden and Chakra Depletion / Low Reserves conditions are never applied; any existing naruto conditions are cleared immediately. Existing actors default to enabled with no behavioral change.

## v1.0.32 - 2026-06-16

- Added **persistent chakra condition recovery state** (#125): Chakra Depletion now persists until both Chakra Pool and Reserve are fully recovered, excluding temporary chakra. While in depletion, PF1e `exhausted` downgrades to module-owned `fatigued` once Reserve reaches 50%+, and Low Reserve fatigue above the 25% threshold can be delayed until combat ends instead of applying immediately mid-encounter.
- Fixed **depleted pool rest recovery** (#126): while under Chakra Depletion, normal rest and long-term care now recover `floor(max / 4)` or `floor(max / 2)` of the Chakra Pool **incrementally**, capped at max, instead of overwriting the pool to those values and blocking further recovery on later rests.

## v1.0.31 - 2026-06-15

- Added **real-duration gate buffs** (#122): Kai-Mon, Sei-Mon, and Heal Gate now carry a finite round duration (character level in rounds) instead of short-cycling 1-round toggle buffs. A new `updateCombat` hook charges HP / chakra-damage upkeep at the start of each actor's turn; natural buff expiry triggers teardown (fatigue + delete) rather than re-application. Toggle-model buffs (stances, rank maintenance) are completely unchanged.
- Fixed **teardown ordering** in `tearDownDurationBuff` (#123): the Fatigued condition was being applied after the buff was deleted, creating a potential race. It is now applied first.
- Fixed **Uzukaze Rengeki** weapon selection (#124): `weaponAttack.filter` was `unarmedOnly`, which only searches for natural attack items (subType `"natural"`). Changed to `meleeOrUnarmed` so actors with equipped melee weapons can use the technique normally — consistent with Jiki-Uchi and other melee techniques.

## v1.0.30 - 2026-06-14

- Added **Heal Gate** (`KYU-MON KAI`) start-of-turn automation (#119): a reusable `chakraDamage` maintenance path now spends temporary chakra first, then chakra pool, doubles any unabsorbed remainder into HP damage, and leaves chakra reserve untouched. The gate also applies mastery-scaling Fast Healing each turn, clears fatigued/exhausted while active, and ends itself if upkeep overflow would be lethal.
- Added **Life Gate** (`SEI-MON KAI`) automation: the technique now uses forced HP upkeep through the unified maintenance engine, the companion buff grants **8 temporary chakra**, and any unused portion of that grant is cleaned up when the buff ends instead of lingering on the actor.
- Fixed **Life Gate mastery step 5** upkeep scaling: HP-upkeep formulas now evaluate with injected `@mastery` roll data, so `4 - floor(@mastery / 5)` correctly becomes **3 HP/round** at mastery 5 instead of always dealing 4.

## v1.0.29 - 2026-06-13

- Added **Amatsu no Karada** stance machinery (#114): a new stance archetype where a technique enters for chakra once and then each turn prompts to pay an HP cost or break it. Mastery waiver at the configured step silences the prompt from that point on. Element stances built on this archetype allow picking the attack's damage element(s) on entry — single element or two elements (1d6+1d6) at the double-element mastery step — injected at roll time via `pf1PreDamageRoll`.
- Added **forced HP upkeep** variant for Kai-Mon Kai (Initial Gate Release) (#116): a `upkeepMode: "forced"` discriminator on `automation.maintenance` that auto-applies the HP cost each turn with no prompt and ends the stance if the cost would drop HP to 0 or below. Never waivable by mastery. Splits `applyHpCost` into `rollHpCost` + `commitHpCost` so the guard check runs before the deduct.
- Replaced the separate stance, HP-upkeep, and rank-cost maintenance paths with a **unified turn-maintenance engine** (#118): a single `processTurnMaintenance(actor)` entry point resolves every active maintenance contract (mode-choice, HP-upkeep prompt, HP-upkeep forced, rank cost) for an actor at start-of-turn. Legacy `automation.stance*` fields are migrated to the nested `automation.maintenance` schema by `TechniqueDataModel`; compendium techniques are repacked with the new block. The Automation tab now exposes a unified Maintenance section in place of the old per-type controls.
- Fixed a **Synckit false positive** for techniques with the new maintenance fields (#117): `applyTechniqueSystemDefaults` now backfills `stanceUpkeep`, `elementChoice`, `upkeepFormula`, `upkeepMode`, `upkeepWaiverStep`, and `elementDoubleStep` so the diff normalizer fills both sides and a no-op sheet open/close no longer reports out-of-date.

## v1.0.28 - 2026-06-13

- Added an **auto-generated technique stat block** above the description: discipline, rank, complexity, chakra cost, learn DC, successes, threshold, perform DC and components now render automatically from the technique's structured fields (mirroring PF1e's spell header), so descriptions no longer need those values typed by hand. Stripped the hand-typed Type/Rank/Chakra Cost/Learn DC/Perform DC/Components block from all 1297 technique descriptions accordingly.
- The technique stat block now also appears in the **chat card** produced by `item.use()`, matching how spells render their header. Achieved by wrapping `ItemPF#getDescription` for technique items and sharing a `renderTechniqueHeader` helper between the sheet and the card.
- Removed the **redundant discipline/rank/complexity line** that was duplicated at the top of the technique sheet's Description tab.
- Fixed a **Synckit false positive**: opening and closing a technique sheet (a no-op) wrote `system.automation.stanceMode` onto the embedded item, which the diff normalizer didn't backfill, making techniques wrongly report **out-of-date**. `applyTechniqueSystemDefaults` now backfills `automation.stanceMode` on both sides of the diff.
- Normalized the **Kanigakure Hiden: Raiton - Denki Shokku** technique/buff name to ALL CAPS so it matches the casing of every other technique-buff (it was the only Title-Case entry).
- Shortened the bonus-source label shown in **damage/attack roll breakdowns** to the **Japanese name only** (e.g. `CHAMPURU DAICHI SUTANSU -AYAUI APPUKU` instead of the full `JAPANESE (ENGLISH)` string). Done purely in data by setting an explicit `flavor` on every technique-buff change — PF1e labels each roll-breakdown change with `change.flavor`. Buff names themselves (both languages) are unchanged. Already-applied buffs pick up the short label when re-applied.
- Added `tools/normalize-buff-display-names.mjs`.

## v1.0.27 - 2026-06-12

- Added **Homebrew** compendium folder with 5 player-character techniques for Dattoumaru Ikazuchi: **Kanigakure Hiden: Raiton - Denki Shokku** (Ninjutsu Rank 1 B-Class Hijutsu — lightning aura buff), **Kanigakure Hiden Ougi: Amateraasu no Namida** (Chakra Control Rank 2 D-Class Hijutsu/Ougi swift action — jade DR-bypass), **Kanigakure Hiden Taijutsu: Yuki Yama** (Taijutsu Rank 3 B-Class Hijutsu — momentum counter + prone), **Kanigakure Hiden Taijutsu: Kani Giri** (Taijutsu Rank 4 B-Class Hijutsu — melee + bull rush + prone), and **Rokugan Kinjutsu: Gisei** (Chakra Control Rank 4 C-Class Kinjutsu immediate action — sacrifice chakra to boost failed Fortitude saves).

## v1.0.26 - 2026-06-12

- Added **per-round Dex/Str mode-choice** for Champuru stances. Performing a mode-choice stance (e.g. `CHAMPURU DAICHI SUTANSU -AYAUI APPUKU`) applies a self-buff that expires at the start of the user's turn and prompts to keep the mode, switch between **Dexterity** (+2 attack / Acrobatics) and **Strength** (+2 damage / CMB), or break the stance. Maintenance is free — only the initial perform pays chakra. Both mode buffs carry a context note for the +2 dodge vs attacks of opportunity. Stances opt in via a new `system.automation.stanceMode` toggle on the technique's Automation tab.
- Added `stance-buffs.mjs` + `stance-buff-maintenance.mjs` mirroring the rank-buff maintenance lifecycle, and two variant buffs (`(Dexterity)` / `(Strength)`) to the `technique-buffs` compendium.

## v1.0.25 - 2026-06-11

- Added **238 Community Compendium techniques** to the `naruto-d20.techniques` compendium, covering every technique from the Community Compendium source in narutod20_db. Includes a new `tools/import-community-compendium.mjs` converter and auto-generated actions for all new entries. 7 techniques already present under the same name were skipped.
- Fixed icon paths on the 238 Community Compendium techniques: icons now point to `systems/pf1/icons/` (matching all pre-existing Redux techniques) instead of the non-existent `modules/naruto-d20/icons/` path.

## v1.0.24 - 2026-06-11

- Added **content source** support to technique items: the technique sheet now shows PF1e's standard source editor (title + page fields) and the `sources` ArrayField was added to `TechniqueDataModel` so Foundry's schema validation preserves the data at runtime.
- Populated `system.sources` on all 1053 techniques in the `naruto-d20.techniques` compendium, referencing **NarutoD20 Redux v1.3** with the canonical page number from the narutod20_db database.
- Synced page numbers across 436 techniques whose page references had drifted from the canonical narutod20_db source.

## v1.0.23 - 2026-06-10

- Added support for **temporary** and **bonus** rank grants alongside the existing paid (technique-created) grants for Speed Rank (KOUSOKU) and Strength Rank (JOURYOKU). Temp grants do not stack with paid ranks (max wins); bonus grants add on top. The effective rank is computed once per key and only the designated carrier buff item applies it — all other active rank buffs of the same key zero out to prevent double-application.
- Replaced the separate `speed-rank-penalties.mjs` and `str-rank-bonuses.mjs` hooks with a unified `rank-rolldata.mjs` on `pf1GetRollData`, and extracted rank combination logic into `rank-effective-level.mjs`.
- Added a **Naruto Rank** section to PF1e buff sheets so GMs can configure grant type (paid / temp / bonus) directly on any rank buff item.
- Added `SPEED_RANK_GRANT` and `STRENGTH_RANK_GRANT` entries to the `technique-buffs` compendium.

## v1.0.22 - 2026-06-09

- Fixed JOURYOKU (Strength Rank) progression formulas: replaced ad-hoc roll expressions with a lookup table injected via `pf1GetRollData`, correcting `carryMult` at ranks 4–5 and `strMod`/`actions` at ranks 6–10. Fixed KOUSOKU speed bonus at rank 10 (+60 ft, not +55 ft). Includes migration v7 to update existing world buff items.

## v1.0.21 - 2026-06-09

- Automated KOUSOKU (Speed Rank) penalties: the effective rank applied to armor/encumbrance and immobilizing-condition penalties is now derived from PF1e roll data, preserving the stored base rank. Includes a migration pass for existing buffs and compendium updates.
- Fixed Chakra tab state loss on re-render: discipline filter, search query, and expanded technique descriptions are now stored on the sheet instance and restored after every `actor.update()` re-render (e.g. after spending chakra), matching PF1e's own spell-list pattern.
- Repaired corrupted LevelDB manifests in the classes, feats, and technique-buffs compendia caused by Foundry's runtime compaction leaving CURRENT pointing to a deleted MANIFEST. Includes a repacked technique-buffs compendium with the JOURYOKU buff source edit.

## v1.0.20 - 2026-06-08

- Fixed technique weapon-attack saves so selected PF1e attack items inherit the technique's save type and Technique DC instead of showing `DC 0` in chat.
- Added missing Fortitude saves to `SANGEKI HISSATSU WAZA: NIGEKI` and `SANGEKI HISSATSU WAZA: SANGEKI`, and repacked the techniques compendium.
- Updated contributor docs and QA notes for save propagation, `weaponAttack.extraAttacks`, and the selected-attack technique flow.

## v1.0.19 - 2026-06-08

- Learn and mastery technique checks now post a single chat card. The progress result (Learn/Mastery check vs DC, successes, training blocks, and training chakra) is appended onto the roll card as PF1e-style **Info** / **Training** property groups, instead of a separate second card. Reroll and "Add Action Point" now act on that same card.
- Added the `NarutoD20.Cards.TrainingHeader` label (English and pt-BR) and documented the design in `docs/learning-mastery-chat-cards.md`.

## v1.0.18 - 2026-06-08

- Reroll cards now show which keep option was chosen: "Kept new result", "Kept lower result", or "Kept higher result" instead of the generic "Kept result" label. Localized in both English and pt-BR.

## v1.0.17 - 2026-06-08

- Added Chakra Resistance field to technique items, mirroring PF1e's Spell Resistance mechanic. Techniques that apply Chakra Resistance now show a "Chakra Resistance" pill in the expanded item summary row and a checkbox on the Details tab of the technique sheet.
- Synced Chakra Resistance data from the source DB: 429 of 1053 techniques are now marked as chakra-resistant.
- Added `tools/sync-technique-cr-from-db.mjs` for future re-sync from the external DB.

## v1.0.16 - 2026-06-08

- Changed activation cost for all Speed Rank (Kousoku) and Strength Rank (Jouryoku) techniques (Ranks 1–5) from Standard Action to Free Action.
- Fixed Zettai Bougyo's activation from Standard Action to Move Action.
- Fixed technique card data (Hekiden) being lost when rolling through selected unarmed attacks.
- Fixed the download URL in module.json to use `releases/latest/download/module.zip` instead of a hardcoded version tag.

## v1.0.15 - 2026-06-07

- Fixed the technique weapon/attack selector so it honors each technique's descriptors. Techniques with an unarmed descriptor (Kick, Punch, Kick or Punch, Punch or Kick) now offer only unarmed natural attacks; Armed techniques offer only weapons; techniques carrying both offer both. Previously an unarmed technique such as Gouken: Konoha Reppuu also listed equipped weapons (Kunai, Daikunai) alongside the unarmed strikes.
- Kept `weaponAttack.filter` as the melee/ranged refinement for armed weapons, and as the fallback for techniques that have no attack descriptor.
- Fixed Ryuutsuki (Dragon Thrust) so it offers unarmed attacks in addition to melee weapons.

## v1.0.14 - 2026-06-07

- Fixed the Community Compendium class descriptions where OCR conversion had mashed talent-tree options into single run-on paragraphs. Each talent, mastery, and feral power now reads as its own entry across Deft Skirmisher, Beast Tamer, Elemental Master, Master Thrower, Ninja Crafter, Shadow Adept, Shunjutsu Master, Space-Time Specialist, and Shinobi Squad Leader.
- Rebuilt structure the OCR had broken: the Deft Skirmisher headings split mid-word, the Akatsuki Spy "DC Knowledge" table, and the Battle Maiden special-mount stat legend and abilities.
- Regenerated the affected class compendium entries from the corrected sources; only the displayed descriptions changed, with all class mechanics, IDs, and feat grants left intact.

## v1.0.13 - 2026-06-07

- Added 25 Community Compendium advanced classes to the classes compendium: Akatsuki Spy, Battle Maiden, Beast Tamer, Chakra Fighter, Chemist, Clansman, Dao Shi Monk, Dervish Dancer, Elemental Master, Hitokiri, Holy/Unholy Warrior, Iaijutsu Master, Master Thrower, Ninja Crafter, Ryukyu Swordsman, Sannin, Sensory Shinobi, Shadow Adept, Shinobi Scribe, Shinobi Squad Leader, Shunjutsu Master, Space-Time Specialist, Specialist Summoner, Sword Saint, Tora Oshiego.
- Each new class carries a themed PF1e icon, and its Base Attack Bonus, saving throw, and Defense progressions were verified faithful to the source books at every level.
- Taught the class generator to reproduce the irregular save and BAB tables some Community Compendium classes print, so their formulas match the books exactly.

## v1.0.12 - 2026-06-07

- Added 14 Bloodline prestige classes to the classes compendium: Akimichi Master, Bulwark, Clairvoyant Assassin, Inuzuka Beastmaster, Kaguya Marauder, Nara Shadowmaster, Piercing Seer, Ravager, Symbiote Bugmaster, Uchiha Elite, Uzumaki Warrior, Waterbender, Wind Walker, Yamanaka Spymaster.
- Refreshed the generated class descriptions for the Bloodline classes from standardized local Markdown sources.

## v1.0.11 - 2026-06-07

- Added 29 prestige classes to the classes compendium: Beastlord, Berserker, Blinkstrike, Devastator, Elementalist, Exalted One, Exarch, Exemplar, Genjutsu Master, Interrogator, Living Puppeteer, Master Artisan, Master Strategist, Ninja Hunter, Outlaw, Pain Engine, Poisoner, Reaver, Rising Star, Sage, Shade, Skirmisher, Sohei, Summoner, Swarmwrecker, Sword Savant, Takedown Specialist, Technique Analyst, Technowarrior.
- Added 21 advanced classes to the classes compendium: Beastmaster, Commando, Gadgeteer, Grand Scholar, Master Infiltrator, Medical Specialist, Ninja Police, Ninja Scout, Puppeteer, Sacred Fist, Shadow Hand, Sharpshooter, Shinobi Adept, Shinobi Bodyguard, Shinobi Swordsman, Shuriken Expert, Soul Edge, Specialist, Squad Captain, Taijutsu Master, Wild Technician.
- Updated Livewire class data.

## v1.0.10 - 2026-06-06

- Fixed class skills for Fast Paragon, Strong Ninja, Strong Paragon, Tough Ninja, and Tough Paragon classes.

## v1.0.9 - 2026-06-06

- Added a Classes compendium pack with base ninja classes (Strong, Fast, Dedicated, Charismatic, Smart, Tough) and their matching Paragon variants.
- Added Deft Skirmisher and Livewire prestige classes to the compendium.
- Added pack/unpack scripts for the classes compendium (`npm run pack:classes`, `unpack:classes`, `pack:all`, `unpack:all`).

## v1.0.8 - 2026-06-05

- Added Denjiba Reiki no Jutsu (Electromagnetic Aura Technique) to the techniques compendium and rebuilt the techniques pack.
- Added Naruto chat roll context options for Action Points and rerolls on Tap Reserves, shinobi learn checks, technique perform checks, and learn/mastery attempt rolls.
- Reworked learn/mastery rerolls and Action Points from the d20 roll card so they reprocess progression state, chakra deductions, and result cards safely.

## v1.0.7 - 2026-06-04

- Fixed Synckit so actor-owned technique state no longer marks compendium-sourced techniques out of sync: current daily-use charges and mastery training progress are ignored during diffing.
- Preserved local learning, mastery progress, mastery step, and daily-use charge state when syncing an actor-owned technique from the compendium.

## v1.0.6 - 2026-06-04

- Added mastery step 5 free rounds for Strength Rank and Speed Rank techniques: mastered rank techniques now prompt for the once-per-day 5-round free activation instead of paying chakra.
- Added PF1e daily use tracking to the rank techniques so resting with Restore Daily Uses restores the mastery free use.
- Added the same mastery free-use option when a rank buff reaches its maintenance point.
- Added daily use data to all Strength Rank and Speed Rank technique source JSON and rebuilt the techniques pack.

## v1.0.5 - 2026-06-04

- Added automated Jouryoku and Kousoku rank buffs: using a Strength Rank or Speed Rank technique now applies the shared buff at the matching level.
- Added chakra costs to Strength Rank and Speed Rank technique source JSON and rebuilt the techniques pack.
- Added upkeep prompts for active rank buffs: when maintenance is due, the owner can spend the rank's chakra cost to keep the buff active or deactivate it.
- Shared chakra spending logic between technique use and rank buff upkeep so temporary chakra, pool chakra, and Emergency Transfer resolve consistently.

## v1.0.4 - 2026-06-03

- Added a mastery learning process: roll learn checks toward the next mastery step from the technique's Master button, tracking attempts, failure insight, training blocks/chakra, four-hour-block mode, and the post-roll Action Point re-evaluation. On enough successes the technique advances one mastery step.
- Changed the Details tab Mastery field to display-only — the achieved step is now earned through the mastery learning process, with the GM panel providing the manual override.

## v1.0.3 - 2026-06-03

- Added learning techniques by spending Empathy Points: click Empathy Points on the Chakra tab to open the technique browser, pick a technique, and learn it for a cost equal to its skill threshold. Techniques learned this way are flagged "via Empathy" on the sheet and the Chakra tab.
- Fixed roll-less technique chat cards (Empathy learning, training interruption, unmapped-discipline learn) so they honour the active roll mode instead of always posting publicly.
- Fixed Raite so it uses the unarmed attack configuration.

## v1.0.2 - 2026-06-03

- Added GM-editable successes/failures to technique learning, with assorted sheet polish.
- Fixed Melee touch techniques so they no longer add the Strength modifier to damage, including the Disarming Throw and Flying Throw throw techniques.
- Fixed technique use so the auto-perform chat card is suppressed correctly and roll visibility is preserved.
- Fixed Kensoku: Iaiken so its bonus damage dice no longer multiply on a critical hit.
- Fixed the Electric Shock buff (Kanigakure Hiden: Denki Shokku) to use the native Electricity damage type and apply its bonus to natural attacks.

## v1.0.1 - 2026-06-03

- Renamed the technique sync UI from Medkit to Synckit and refined its sheet integration.
- Fixed Synckit so local mastery changes on actor-owned techniques no longer mark entries out of sync.
- Fixed Training technique learning to resolve its learn discipline from subtype, including prompted selection for empty or multi-discipline cases.
- Changed technique costs and training-chakra costs to use only temp chakra and pool automatically; reserve now stays manual through Tap Reserves, while Emergency Transfer remains as a separate depletion rule.
- Fixed Tap Reserves bookkeeping so temporary chakra and reserve updates stay aligned with the revised chakra flow.
