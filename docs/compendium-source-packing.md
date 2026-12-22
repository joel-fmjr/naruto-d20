# Compendium source ↔ packs workflow

How the `techniques` compendium is edited. The data lives in two forms and you
always edit the **source**, then **pack** it into the form Foundry loads.

## The two forms

| Form | Path | Role |
|---|---|---|
| **Source** (editable) | `packs/_source/techniques/*.json` | One JSON file per technique. Human-editable, diff-friendly, the source of truth committed to git. |
| **Packed** (runtime) | `packs/techniques/` | A LevelDB database. This is what Foundry actually reads at runtime. **Never hand-edit** — it is generated from the source. |

> The repository was restructured in #28 to nest each compendium under its own
> subfolder (`packs/_source/techniques/`, not `packs/_source/` directly). Any
> transform script must point its source directory at `packs/_source/techniques`.

## The round trip

```
packs/techniques/ (LevelDB)  ──unpack──▶  packs/_source/techniques/*.json
                                                    │
                                              edit / transform
                                                    │
packs/techniques/ (LevelDB)  ◀───pack────  packs/_source/techniques/*.json
                                                    │
                                              F5 in Foundry
```

The npm scripts (in `package.json`) wrap the `@foundryvtt/foundryvtt-cli`:

| Command | What it does |
|---|---|
| `npm run unpack` | LevelDB `packs/techniques/` → JSON source. Run this only when you need to start from the current packed data (e.g. after someone edited in-app). It **overwrites** the source files. |
| `npm run pack` | JSON source → LevelDB `packs/techniques/`. **Required** for any source edit to reach the game. |

Run `npm install` once first so `node_modules/.bin/fvtt` exists.

## Editing the source

Two ways, both operating on `packs/_source/techniques/*.json`:

1. **By hand** — open the JSON and edit fields. Each file is a full document
   (`_id`, `name`, `type: "naruto-d20.technique"`, `system`, `_key`, …).
2. **With a transform script** under `tools/` — a small Node ESM program that
   reads every JSON, mutates it, and writes it back. No Foundry/CLI needed.

### Technique action shape

PF1e v12 stores `actions`, `changes`, `contextNotes` and `scriptCalls` as
records keyed by row ID, never as lists. Combat behaviour lives in
`system.actions` (techniques use a single entry, under its own `_id`). Never
change an action ID: macros and chat cards point at it. Relevant fields:

```jsonc
{
  "_id": "eIBERKg99jcRIRoK",
  "name": "Use",
  "actionType": "rwak",          // mwak | rwak | spellsave | save | heal | other
  "activation": { "type": "standard", "unchained": { "type": "action", "cost": 2 } },
  "range": { "units": "long" },  // personal|touch|close|medium|long|ft
  "damage": { "parts": [ { "formula": "1d8+1", "types": ["electric"] } ] },
  "save": { "type": "ref", "description": "Reflex half" },
  "ability": { "attack": "dex", "damage": "str", "critRange": 20, "critMult": 2 }
}
```

**Attack types in Naruto d20:** only weapon attack action types are used —
`mwak` (melee) and `rwak` (ranged). They roll attacks on **DEX**
(`ability.attack = "dex"`). If the action deals damage, that damage uses
**STR** (`ability.damage = "str"`). Some melee touch techniques only roll an
attack to apply a save/effect and have no damage block. PF1e's *spell* attack
types (`msak`/`rsak`) are **not** used: they key off a spellcasting class
ability that techniques don't have. Non-attack actions use
`spellsave`/`save`/`heal`/`other`.

### Technique weapon attacks

Some techniques use an actor's existing weapon or attack item instead of
rolling the technique action directly. Configure this with
`system.flags.dictionary.weaponAttack.*`:

- `weaponAttack.mode: "selected"` opens the selector.
- `weaponAttack.filter` is `meleeWeapon`, `rangedWeapon`, `unarmedOnly`, or
  `meleeOrUnarmed` (`meleeWeapon` default).
- `weaponAttack.damageMode` is `add` by default. Use `replace` when the selected
  attack should provide the attack roll only and the technique action should
  provide the damage.
- `weaponAttack.attackBonus`, `damageBonus`, and `nonCritDamageBonus` add
  technique-specific formulas to the selected action.
- `weaponAttack.extraAttacks` adds semicolon-separated `formula|label` attack
  entries, such as `-5|Second Attack;-10|Third Attack`.

If the technique action defines `save.type`, the selected attack inherits that
save and uses the Technique DC formula even when `damageMode` remains `add`.

### Damage transforms

Techniques can apply a generic roll-time damage transform through
`system.automation.damageTransform`. This works for direct technique actions and
for delegated `weaponAttack` rolls:

```json
"automation": {
  "damageTransform": {
    "enabled": true,
    "multiplier": 2,
    "damageType": "piercing",
    "label": "Gatotsu"
  }
}
```

`multiplier` duplicates only PF1e damage parts that are normally multiplied on
critical hits (`normal` and `crit` parts). `nonCrit` damage is converted to the
configured `damageType`, but is not duplicated.

## Transform scripts (`tools/`)

| Script | npm alias | Purpose |
|---|---|---|
| `add-actions.mjs` | `npm run add-actions` | Generates one entry in `system.actions` for techniques from their flat fields (range, save, damage in description, …). **Skips** any technique that already has actions (use `--force` to override, `--dry-run` to preview). |
| `validate-compendia.mjs` | `npm run validate:compendia` | Validates the source of every pack: item types, IDs, action/change/link shape, technique rank/complexity/discipline, `weaponAttack` config and automation buff matches. It also rejects v11 data: lists where v12 has records, `_pending`, old skill IDs (`skill.per`), `sav.*` targets and classes without `system.tag`. Use `-- --strict-warnings` to fail on warnings too. |
| `compare-compendia.mjs` | — | `node tools/compare-compendia.mjs [revision]` lists what changed in the source since a commit. Documents saved by the same PF1e version are compared in full, so run it after any bulk change. Across a PF1e conversion it checks only the fields listed at the top of the file. |

### Converting old data

`scripts/dev/convert-packs.mjs` converts packs that still hold v11 data. It runs
inside Foundry because PF1e's own migration does most of the work:

1. Open a disposable world, in English, with only this module enabled.
2. Run in the browser console, as GM, and check that `pending` is 0 everywhere:
   ```js
   const { convertModulePacks } = await import("/modules/naruto-d20/scripts/dev/convert-packs.mjs");
   await convertModulePacks();
   ```
3. Return to the setup screen, so Foundry releases the packs.
4. Run `npm run unpack:all`. It names files after the current document names, so
   delete the leftover file of any document that now appears twice.
5. Run `node tools/compare-compendia.mjs` and fix what it lists. PF1e 12.1 is known
   to drop a critical multiplier stored without `critRange` (write both, `20` and
   `3`), and to break up free text in an actor's energy resistance.
6. Run `npm run validate:compendia` and `npm run pack:all`.

Foundry rewrites files under `packs/` whenever a world is open. Commit only what
`npm run pack:all` wrote with Foundry back on the setup screen.

Convention for new transforms: scan `packs/_source/techniques/`, only rewrite a
file when something actually changed, support `--dry-run`, and print a summary.

## Full procedure for a source-wide edit

```sh
npm install                       # once
npm run unpack                    # only if you must resync source from the DB first
node tools/<your-transform>.mjs --dry-run   # preview
node tools/<your-transform>.mjs             # apply to source JSON
# review `git diff` on packs/_source/techniques/
npm run validate:compendia
npm run pack                      # rebuild packs/techniques/ (LevelDB)
# F5 in Foundry to load the new pack
```

## Verification

- `git diff --stat packs/_source/techniques/` shows the expected file count changed.
- `npm run validate:compendia` exits with 0 errors before packing.
- Grep the source to confirm the change, e.g.
  `grep -rl '"actionType": "rsak"' packs/_source/techniques/ | wc -l` → `0`.
- After `npm run pack`, the LevelDB files under `packs/techniques/` are updated
  (`git status` shows them modified).
- In Foundry (F5), open the techniques compendium and confirm the action on a
  converted technique uses DEX to hit and STR for damage.
