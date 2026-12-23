# PF1 Buff Changes Reference

Esta referencia lista os `Changes` que um item `buff` do PF1e 12.1 pode aplicar.
Ela foi verificada no codigo-fonte da 12.1 (`module/config.mjs`, veja
[`CLAUDE.md`](../CLAUDE.md)) e contra os targets extras registrados por este
modulo em `scripts/core/flag-paths.mjs` e `scripts/core/pf1-config.mjs`.

No JSON do item, cada change fica em `item.system.changes`, um registro cuja chave é o `_id`
(no PF1e v11 era uma lista):

```json
"changes": {
  "Od4s2Z7fj3uMq2wn": {
    "_id": "Od4s2Z7fj3uMq2wn",
    "formula": "2",
    "target": "ac",
    "type": "deflection"
  }
}
```

A chave e o `_id` precisam ser iguais.

## Campos

| Campo | Valores | Uso |
| --- | --- | --- |
| `operator` | `add` (padrao), `set` | `add` soma ao alvo; `set` substitui o valor do alvo. |
| `target` | uma chave das tabelas abaixo | Define qual estatistica do actor sera afetada. |
| `type` | uma chave de bonus type | Controla stacking. |
| `formula` | formula PF1/Foundry | Pode usar roll data, como `@abilities.wis.mod`. |
| `priority` | numero, padrao `0` | PF1 processa prioridades maiores mais cedo; negativas rodam mais tarde. |

O campo `continuous` do v11 nao e mais gravado no item.

Tipos que empilham entre si: `untyped`, `untypedPerm`, `dodge`, `racial`,
`circumstance`. Os demais usam o maior bonus positivo do mesmo tipo. Penalidades
negativas normalmente acumulam por diferenca aplicada pelo engine.

## Bonus Types

| Chave | Label PF1 |
| --- | --- |
| `untyped` | Untyped |
| `untypedPerm` | Untyped (Permanent) |
| `base` | Base |
| `enh` | Enhancement |
| `dodge` | Dodge |
| `haste` | Haste |
| `inherent` | Inherent |
| `deflection` | Deflection |
| `morale` | Morale |
| `luck` | Luck |
| `sacred` | Sacred |
| `insight` | Insight |
| `resist` | Resistance |
| `profane` | Profane |
| `trait` | Trait |
| `racial` | Racial |
| `size` | Size |
| `competence` | Competence |
| `circumstance` | Circumstance |
| `alchemical` | Alchemical |

Este modulo acrescenta `feat`, `synergy` e `aptitude`.

## Core PF1 Targets

`Aplicacao` indica quando o valor entra no actor. `prepared` altera dados
preparados do actor; `roll/deferred` e calculado quando a rolagem usa aquele
tipo de bonus; `simple` roda antes do roll data completo existir.

### Defense

| Target | Label PF1 | Aplicacao |
| --- | --- | --- |
| `ac` | Generic AC | prepared |
| `aac` | Armor AC | prepared |
| `sac` | Shield AC | prepared |
| `nac` | Natural Armor AC | prepared |
| `tac` | Touch AC | prepared |
| `ffac` | Flat-footed AC | prepared |
| `cmd` | Combat Maneuver Defense | prepared |
| `ffcmd` | Flat-footed CMD | prepared |
| `spellResist` | Spell Resistance | prepared |

### Saving Throws

| Target | Label PF1 | Aplicacao |
| --- | --- | --- |
| `allSavingThrows` | All Saving Throws | roll/deferred |
| `fort` | Fortitude | roll/deferred |
| `ref` | Reflex | roll/deferred |
| `will` | Will | roll/deferred |

### Attack

| Target | Label PF1 | Aplicacao |
| --- | --- | --- |
| `attack` | All Attack Rolls | roll/deferred |
| `bab` | Base Attack Bonus | prepared |
| `wattack` | Weapon Attack Rolls | roll/deferred |
| `sattack` | Spell Attack Rolls | roll/deferred |
| `mattack` | Melee Attack Rolls | roll/deferred |
| `nattack` | Natural Attack Rolls | roll/deferred |
| `rattack` | Ranged Attack Rolls | roll/deferred |
| `tattack` | Thrown Attack Rolls | roll/deferred |
| `critConfirm` | Critical Confirmation | roll/deferred |
| `cmb` | Combat Maneuver Bonus | roll/deferred |

`cmb.<maneuver>` afeta uma manobra so. O target interno `~attackCore` escreve em
`system.attributes.attack.shared` e nao aparece no seletor.

### Damage

| Target | Label PF1 | Aplicacao |
| --- | --- | --- |
| `damage` | All Damage Rolls | roll/deferred |
| `wdamage` | Weapon Damage | roll/deferred |
| `mwdamage` | Melee Weapon Damage | roll/deferred |
| `rwdamage` | Ranged Weapon Damage | roll/deferred |
| `twdamage` | Thrown Weapon Damage | roll/deferred |
| `rdamage` | All Ranged Damage | roll/deferred |
| `mdamage` | All Melee Damage | roll/deferred |
| `ndamage` | Natural Attack Damage | roll/deferred |
| `sdamage` | Spell Damage | roll/deferred |

### Ability Scores

| Target | Label PF1 | Aplicacao |
| --- | --- | --- |
| `str` | Strength | prepared |
| `dex` | Dexterity | prepared |
| `con` | Constitution | prepared |
| `int` | Intelligence | prepared |
| `wis` | Wisdom | prepared |
| `cha` | Charisma | prepared |
| `strMod` | Strength Modifier | prepared |
| `dexMod` | Dexterity Modifier | prepared |
| `conMod` | Constitution Modifier | prepared |
| `intMod` | Intelligence Modifier | prepared |
| `wisMod` | Wisdom Modifier | prepared |
| `chaMod` | Charisma Modifier | prepared |
| `strPen` | Strength Penalty | prepared |
| `dexPen` | Dexterity Penalty | prepared |
| `conPen` | Constitution Penalty | prepared |
| `intPen` | Intelligence Penalty | prepared |
| `wisPen` | Wisdom Penalty | prepared |
| `chaPen` | Charisma Penalty | prepared |

### Ability Checks

| Target | Label PF1 | Aplicacao |
| --- | --- | --- |
| `allChecks` | All Ability Checks | roll/deferred |
| `strChecks` | Strength Checks | roll/deferred |
| `dexChecks` | Dexterity Checks | roll/deferred |
| `conChecks` | Constitution Checks | roll/deferred |
| `intChecks` | Intelligence Checks | roll/deferred |
| `wisChecks` | Wisdom Checks | roll/deferred |
| `chaChecks` | Charisma Checks | roll/deferred |

### Health

| Target | Label PF1 | Aplicacao |
| --- | --- | --- |
| `mhp` | Hit Points | prepared |
| `wounds` | Wounds | prepared |
| `vigor` | Vigor | prepared |

### Skills

| Target | Label PF1 | Aplicacao |
| --- | --- | --- |
| `skills` | All Skills | roll/deferred |
| `unskills` | Untrained Skills | roll/deferred |
| `strSkills` | Strength Skills | roll/deferred |
| `dexSkills` | Dexterity Skills | roll/deferred |
| `conSkills` | Constitution Skills | roll/deferred |
| `intSkills` | Intelligence Skills | roll/deferred |
| `wisSkills` | Wisdom Skills | roll/deferred |
| `chaSkills` | Charisma Skills | roll/deferred |
| `bonusSkillRanks` | Bonus Skill Ranks | prepared |

Uma pericia especifica usa `skill.<id>`; com subpericia,
`skill.<id>.<subId>`. `skill.~<id>` afeta so a pericia, sem passar para as
subpericias do grupo. As pericias sao itens, e o `<id>` e o `system.identifier`
dele: os Knowledge sao subpericias, como `knowledge.arcana`. As abreviacoes do v11
(`acr`, `per`, `kar`) nao funcionam mais; a conversao esta em
`scripts/data/skill-ids.mjs`.

As disciplinas do modulo usam `skill.ckc`, `skill.fui`, `skill.gnj`, `skill.nin` e
`skill.tai`. Athletics e `skill.athletics`.

| Target | Label PF1 |
| --- | --- |
| `skill.acrobatics` | Acrobatics |
| `skill.appraise` | Appraise |
| `skill.artistry` | Artistry |
| `skill.bluff` | Bluff |
| `skill.climb` | Climb |
| `skill.craft` | Craft |
| `skill.diplomacy` | Diplomacy |
| `skill.disableDevice` | Disable Device |
| `skill.disguise` | Disguise |
| `skill.escapeArtist` | Escape Artist |
| `skill.fly` | Fly |
| `skill.handleAnimal` | Handle Animal |
| `skill.heal` | Heal |
| `skill.intimidate` | Intimidate |
| `skill.knowledge.arcana` | Knowledge (Arcana) |
| `skill.knowledge.dungeoneering` | Knowledge (Dungeoneering) |
| `skill.knowledge.engineering` | Knowledge (Engineering) |
| `skill.knowledge.geography` | Knowledge (Geography) |
| `skill.knowledge.history` | Knowledge (History) |
| `skill.knowledge.local` | Knowledge (Local) |
| `skill.knowledge.nature` | Knowledge (Nature) |
| `skill.knowledge.nobility` | Knowledge (Nobility) |
| `skill.knowledge.planes` | Knowledge (Planes) |
| `skill.knowledge.religion` | Knowledge (Religion) |
| `skill.linguistics` | Linguistics |
| `skill.lore` | Lore |
| `skill.perception` | Perception |
| `skill.perform` | Perform |
| `skill.profession` | Profession |
| `skill.ride` | Ride |
| `skill.senseMotive` | Sense Motive |
| `skill.sleightOfHand` | Sleight of Hand |
| `skill.spellcraft` | Spellcraft |
| `skill.stealth` | Stealth |
| `skill.survival` | Survival |
| `skill.swim` | Swim |
| `skill.useMagicDevice` | Use Magic Device |

### Speed

| Target | Label PF1 | Aplicacao |
| --- | --- | --- |
| `landSpeed` | Land | prepared |
| `climbSpeed` | Climb | prepared |
| `swimSpeed` | Swim | prepared |
| `burrowSpeed` | Burrow | prepared |
| `flySpeed` | Fly | prepared |
| `flyManeuverability` | Fly Maneuverability | prepared |
| `allSpeeds` | All Speeds | prepared |

### Spells

| Target | Label PF1 | Aplicacao |
| --- | --- | --- |
| `concentration` | Concentration | roll/deferred |
| `cl` | Caster Level | prepared |
| `dc` | Spell DC | prepared |
| `asf` | Arcane Spell Failure | prepared |

Dynamic spell targets:

| Target pattern | Effect |
| --- | --- |
| `concentration.profile.<profileId>` | Concentration for one spellbook. Common ids: `primary`, `secondary`, `tertiary`, `spelllike`. |
| `cl.profile.<profileId>` | Caster level bonus for one spellbook. |
| `asf.<profileId>` | Arcane spell failure for one spellbook. |
| `dc.school.<schoolId>` | Spell DC for one school. |
| `cl.school.<schoolId>` | Caster level for one school. |

School ids:

| School id | Label PF1 |
| --- | --- |
| `abj` | Abjuration |
| `con` | Conjuration |
| `div` | Divination |
| `enc` | Enchantment |
| `evo` | Evocation |
| `ill` | Illusion |
| `nec` | Necromancy |
| `trs` | Transmutation |
| `uni` | Universal |
| `misc` | Miscellaneous |

### Miscellaneous

| Target | Label PF1 | Aplicacao |
| --- | --- | --- |
| `acpA` | ACP (Armor) | prepared |
| `acpS` | ACP (Shield) | prepared |
| `mDexA` | Max Dexterity Bonus (Armor) | prepared |
| `mDexS` | Max Dexterity Bonus (Shield) | prepared |
| `carryStr` | Carry Strength | prepared |
| `carryMult` | Carry Multiplier | prepared |
| `ageCategory` | Age Category | prepared |
| `ageCategoryPhysical` | Physical Age Category | prepared |
| `ageCategoryMental` | Mental Age Category | prepared |
| `size` | Size | prepared, simple |
| `reach` | Natural Reach | prepared |
| `init` | Initiative | prepared |
| `bonusFeats` | Bonus Feats | prepared |

### Senses

| Target | Label PF1 | Aplicacao |
| --- | --- | --- |
| `senselv` | Vision | prepared |
| `sensedv` | Darkvision | prepared |
| `sensets` | Tremorsense | prepared |
| `sensebse` | Blindsense | prepared |
| `sensebs` | Blindsight | prepared |
| `sensels` | Lifesense | prepared |
| `sensesc` | Scent | prepared |
| `sensetr` | True seeing | prepared |
| `senseths` | Thoughtsense | prepared |

## Naruto D20 Module Targets

Este modulo registra os targets abaixo no hook `pf1.init` e mapeia cada um
para uma flag no hook `pf1.change.targets`. Eles aparecem no mesmo seletor de
Changes de buffs PF1. `<Disc>` e `Ckc`, `Fui`, `Gnj`, `Nin` ou `Tai`; `<disc>` e a
mesma chave em minusculas.

| Target | Categoria | Label | Caminho escrito pelo PF1 |
| --- | --- | --- | --- |
| `chakraPool` | Chakra | Chakra Pool Max | `flags.naruto-d20.chakra.pool.maxBonus` |
| `chakraReserve` | Chakra | Chakra Reserve Max | `flags.naruto-d20.chakra.reserve.maxBonus` |
| `temporaryChakra` | Chakra | Temporary Chakra | `flags.naruto-d20.chakra.pool.tempBonus` |
| `tapReserves` | Chakra | Tap Reserves | `flags.naruto-d20.chakra.tapReserves.buffBonus` |
| `learn<Disc>` | Technique | Learn: ... | `flags.naruto-d20.learn.<disc>.buffBonus` |
| `learnRank<Disc>` | Technique | Maximum Learn Rank: ... | `flags.naruto-d20.learn.<disc>.rankBonus` |
| `learnAttempts<Disc>` | Technique | Extra Learn Attempts: ... | `flags.naruto-d20.learn.<disc>.attemptsBonus` |
| `performThreshold<Disc>` | Technique | Effective Perform Skill Threshold: ... | `flags.naruto-d20.learn.<disc>.performThresholdBonus` |
| `techDcAll` | Technique | Technique DC (All) | `flags.naruto-d20.techniqueDC.all.buffBonus` |
| `techDc<Disc>` | Technique | Technique DC: ... | `flags.naruto-d20.techniqueDC.<disc>.buffBonus` |

Tres targets nao escrevem em lugar nenhum. O modulo soma o valor deles na hora da
rolagem de ataque ou dano:

| Target | Label | Uso |
| --- | --- | --- |
| `strRankCombat` | Strength Rank Combat | Bonus de combate do Strength Rank. |
| `speedRankAttack` | Speed Rank Attack | Bonus de ataque do Speed Rank. |
| `attackNoManeuver` | Attack (excl. maneuvers) | Ataque, sem afetar manobras de combate. |

Use-os em vez de `attack` quando o bonus nao deve ir para o CMB.

## Manual/Internal Targets

Estes targets sao internos do PF1e e nao aparecem no seletor:

| Target | Effect |
| --- | --- |
| `woundThreshold` | Writes `system.attributes.wounds.threshold`. |
| `vehicleSave` | Save dos veiculos. |
| `~attackCore` | Writes `system.attributes.attack.shared`. |

## Change Flags

Buffs tambem podem marcar flags em `item.system.changeFlags`, uma lista de IDs
(no v11 era um mapa de booleanos): `["loseDexToAC"]`. Fazem parte da mesma aba de
Changes do item PF1. No codigo, `actor.changeFlags` e um `Set`.

| Flag | Label PF1 |
| --- | --- |
| `lowLightVision` | Low-light vision |
| `seeInDarkness` | See in darkness |
| `seeInvisibility` | See invisibility |
| `immuneToMorale` | Immune to Morale Effects |
| `loseDexToAC` | Lose Dex to AC |
| `noMediumEncumbrance` | Unaffected by Medium Encumbrance |
| `noHeavyEncumbrance` | Unaffected by Heavy Encumbrance |
| `mediumArmorFullSpeed` | Full Speed in Medium Armor |
| `heavyArmorFullSpeed` | Full Speed in Heavy Armor |
| `noAblScore.<ability>` | No Strength Score, etc. (`str`, `dex`, `con`, `int`, `wis`, `cha`) |
| `haste` | Haste |
| `powerAttack` | Power Attack |
| `piranhaStrike` | Piranha Strike |
| `deadlyAim` | Deadly Aim |
| `pointBlankShot` | Point-Blank Shot |
| `rapidShot` | Rapid Shot |
| `manyshot` | Manyshot |
| `doubleSlice` | Double Slice |
| `weaponFinesse` | Weapon Finesse |

## Context Note Targets

Context notes ficam em `item.system.contextNotes`, um registro com chave igual ao
`_id`, como os changes. Elas nao alteram numeros;
apenas adicionam texto contextual em rolagens ou estatisticas apropriadas.

| Target | Label PF1 | Categoria |
| --- | --- | --- |
| `attack` | Attack Rolls | attacks |
| `critical` | Critical Hits | attacks |
| `effect` | Effects | attacks |
| `melee` | Melee | attacks |
| `meleeWeapon` | Melee Weapon | attacks |
| `meleeSpell` | Melee Spell | attacks |
| `ranged` | Ranged | attacks |
| `rangedWeapon` | Ranged Weapon | attacks |
| `rangedSpell` | Ranged Spell | attacks |
| `cmb` | Combat Maneuver Bonus | attacks |
| `allSavingThrows` | All Saving Throws | savingThrows |
| `fort` | Fortitude | savingThrows |
| `ref` | Reflex | savingThrows |
| `will` | Will | savingThrows |
| `skills` | All Skills | skills |
| `strSkills` | Strength Skills | skills |
| `dexSkills` | Dexterity Skills | skills |
| `conSkills` | Constitution Skills | skills |
| `intSkills` | Intelligence Skills | skills |
| `wisSkills` | Wisdom Skills | skills |
| `chaSkills` | Charisma Skills | skills |
| `allChecks` | All Ability Checks | abilityChecks |
| `strChecks` | Strength Checks | abilityChecks |
| `dexChecks` | Dexterity Checks | abilityChecks |
| `conChecks` | Constitution Checks | abilityChecks |
| `intChecks` | Intelligence Checks | abilityChecks |
| `wisChecks` | Wisdom Checks | abilityChecks |
| `chaChecks` | Charisma Checks | abilityChecks |
| `spellEffect` | Spell Effect | spell |
| `concentration` | Concentration | spell |
| `cl` | Caster Level | spell |
| `ac` | AC | defense |
| `cmd` | Combat Maneuver Defense | defense |
| `sr` | Spell Resistance | defense |
| `init` | Initiative | misc |
| `landSpeed` | Land | speed |
| `climbSpeed` | Climb | speed |
| `swimSpeed` | Swim | speed |
| `burrowSpeed` | Burrow | speed |
| `flySpeed` | Fly | speed |
| `allSpeeds` | All Speeds | speed |

## Observacoes de implementacao

- `size` e um target `simple`; ele roda antes do roll data completo.
- Targets `roll/deferred` podem manter formulas nao deterministicas para serem
  resolvidas no momento da rolagem.
- `morale` e ignorado quando o actor tem imunidade a efeitos de morale.
- Bonus `dodge` positivo em AC e ignorado quando `loseDexToAC` esta ativo.
- `ac` tambem pode afetar CMD dependendo do tipo de bonus; `dodge`/`haste`
  afetam CMD normal, e varios tipos defensivos afetam CMD normal e flat-footed.
- Os targets do Naruto D20 escrevem em flags, sao zerados em
  `pf1.actor.prepareBaseData` e usados em `pf1.actor.prepareDerivedData`.
