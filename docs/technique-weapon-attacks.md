# Technique Weapon Attacks

Some Naruto d20 techniques need to roll through an actor's existing PF1e weapon
or attack item instead of rolling the technique item directly. This is used when
the technique text says to make a normal weapon, ranged, or unarmed attack, and
the roll must inherit all bonuses that PF1e applies to that attack item.

The feature is configured on the technique, in `system.weaponAttack` (Automation tab of the sheet):

```json
"weaponAttack": {
  "enabled": true,
  "filter": "unarmedOnly",
  "damageMode": "replace"
}
```

The other fields are `held`, `charge`, `iteratives`, `attackBonus`, `extraAttacks`, `damageParts`,
`nonCritDamageParts`, `suppressNaturalAttack`, `suppressAbilityDamage` and `suppressDamageBonuses`. The old
`weaponAttack.*` keys in the item's flags dictionary are converted by
`scripts/features/techniques/weapon-attack-migrate.mjs`.

Supported filters (`WEAPON_ATTACK_FILTER_CHOICES`), implemented in
`scripts/features/techniques/weapon-attack.mjs`:

- `meleeWeapon`: equipped melee weapons and weapon-derived attack items.
- `rangedWeapon`: equipped ranged weapons and weapon-derived attack items.
- `thrownWeapon`: thrown attacks only.
- `unarmedOnly`: natural/unarmed attack items only.
- `meleeOrUnarmed`: both melee weapons and unarmed attack items.

`damageMode: "replace"` means the selected attack item supplies the attack roll
context, but the technique action supplies technique-specific action details.
Historically this meant damage replacement only; it now also preserves range,
target, and effect-note data from the technique action. Saves are propagated
whenever the technique action defines one, regardless of the damage mode.

## PF1e flow

Checked in the PF1e 12.1 source, `module/components/action-use.mjs`:

- `ActionUse.process()` calls `Hooks.callAll("pf1.action.init", this)` after the roll data is ready and
  before it generates the attacks and shows the dialog. That is early enough to change
  `actionUse.shared.action` and `actionUse.shared.rollData.action`.
- `actionUse.item`, `actionUse.action` and `actionUse.shared` are not writable, so the module cannot replace
  `actionUse.item` with the technique.
- PF1e sets `shared.saveDC` from `action.getDC(rollData)`.
- `ActionUse.getMessageData()` builds the chat card from the item and `shared.action`. Left alone, the
  card shows the selected attack's name, description and properties instead of the technique's.
- `ActionUse.postMessage()` renders the card from `shared.templateData`.

## Naruto d20 Implementation

The Naruto d20 integration lives in:

`scripts/features/techniques/weapon-attack.mjs`

When a technique has a valid `weaponAttack` config, `performTechnique()` routes
the use through `rollSelectedWeaponAttackWithTechnique()`. That function:

1. Opens a selector listing valid actor weapon/attack actions.
2. Calls `selection.item.use()` so PF1e rolls through the selected attack item.
3. Installs a temporary `pf1.action.init` hook for that one selected item and
   action.

Inside the hook and message wrapper, the module handles three separate concerns.

### Save propagation

When the technique action defines a save, `applyTechniqueSave()` copies its
save data into both the selected action and the cloned roll-data action. A
temporary Technique DC context makes `Action#getDC()` use the technique's
rank, governing ability, action offset, and Technique DC buffs even though PF1e
is rolling an action owned by the selected weapon.

The calculated base value is also written to `actionUse.shared.rollData.dc`,
excluding `rollData.dcBonus` because PF1e adds that conditional bonus while
building labels. PF1e uses the resulting value to build the `DC N` info
property, while the clickable save button uses `shared.saveDC`; updating both
keeps the two displayed values consistent. Cleanup restores the selected
attack's original save data and DC context after the use finishes.

### Action data replacement

For `damageMode: "replace"`, `replaceActionDetails()` copies technique action
fields into both:

- `actionUse.shared.action`
- `actionUse.shared.rollData.action`

Copied fields:

- `damage`
- `ability` damage and critical data
- `notes.effect`
- `notes.footer`
- `range`
- `target`
- `touch`

This lets PF1e keep the selected attack item's attack bonuses while calculating
technique-specific saves, ranges, and effect notes. A cleanup callback restores
the selected action after `selection.item.use()` finishes, so the actor's attack
item is not permanently modified.

### Chat data decoration

Because `ActionUse.item` itself cannot be replaced, PF1e still initially builds
the card as if the selected attack item was used. To fix that, the integration
wraps `actionUse.getMessageData()` for the current use only.

After PF1e prepares its normal card data, `applyTechniqueChatData()` calls
`technique.system.getChatData({ actionId, chatcard: true, rollData })` and rewrites the
display fields in `actionUse.shared.templateData`:

- card name
- item description
- action description
- item/action references used by the template
- header image
- common info properties

It also updates `actionUse.shared.messageData.system.item` and
`actionUse.shared.messageData.system.action` so the stored chat metadata points back
to the technique rather than only the selected attack item.

The result is a hybrid use:

- attack roll math comes from the selected PF1e attack item;
- technique save and DC, range, target, effect text, enriched links, and visible card
  identity come from the Naruto d20 technique.

## Hekiden no Jutsu Fix

`HEKIDEN NO JUTSU (ELECTRICAL SPLIT TECHNIQUE)` now uses:

```json
"weaponAttack": { "enabled": true, "filter": "unarmedOnly", "damageMode": "replace" }
```

This matches the attack-roll behavior needed from `RAITE NO JUTSU`: Hekiden is
rolled through an actor's unarmed attack so unarmed-specific PF1e bonuses apply.

The extra integration work is required because Hekiden has no damage but does
have a Fortitude save and an enriched blinded condition in its description. A
plain selected unarmed attack card would lose those technique details.

## Sangeki Hissatsu Waza Saves

The three selected-attack techniques in this chain define action saves:

- Igeki: `Fortitude partial`
- Nigeki: `Fortitude negates`
- Sangeki: `Fortitude special` for its per-hit Massive Damage save

Because these techniques use the default additive damage mode, they also verify
that save propagation is independent from `damageMode: "replace"`.

## Manual QA

In Foundry VTT 14 with PF1e 12.1:

1. Import or refresh Hekiden on an actor.
2. Ensure the actor has a natural/unarmed attack item with visible attack
   bonuses.
3. Use Hekiden from the technique list.
4. Select the unarmed attack in the selector.
5. Confirm the chat card shows Hekiden's name, description, enriched blinded
   condition, touch range, and Fortitude save button.
6. Confirm the attack roll total includes the same bonuses as the selected
   unarmed attack.
7. Confirm the `DC N` info property and Fortitude button show the same nonzero
   Technique DC.
8. Use Igeki, Nigeki, and Sangeki and confirm each card includes its configured
   Fortitude save and calculated Technique DC.
