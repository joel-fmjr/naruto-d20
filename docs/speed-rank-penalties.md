# Speed Rank (KOUSOKU) Automatic Penalties

Implements the two penalty rules from the KOUSOKU buff description:

- **Immobilizing conditions** (helpless, paralyzed, grappled, pinned) → speed rank drops to **0**.
- **Medium armor** equipped → **−1** speed rank.
- **Heavy armor** equipped → **−3** speed rank.

> **Note on `immobilized`:** it is not a PF1e condition, so it is not in the list (`IMMOBILIZING_CONDITIONS`).

## How it works

The implementation listens to PF1e's `pf1.rollData` hook. When PF1e evaluates roll data for the KOUSOKU buff
item, the hook injects a `data.item.speedRank` object with all table values. The buff's change
formulas read those values.

**Source:** `scripts/features/automation/ranks/effective-level.mjs` (rank, penalties, table) and
`scripts/features/automation/ranks/rolldata.mjs` (`registerRankRollData`, called from
`scripts/lifecycle/setup.mjs`).

When several rank buffs are active, only one of them, the carrier, applies the effective rank; the others
give zero.

### Roll-data shape

`speedRankValues(level)` returns:

```js
{
  level,
  jump: level > 0 ? Math.min(level + 1, 10) : 0,
  dodge: level,
  attack: Math.floor(level / 2),
  speed: level > 0 ? (level === 10 ? 60 : level * 5 + 5) : 0,
  hide: level > 0 ? Math.min(level + 1, 10) : 0,
}
```

The compendium change formulas reference these fields:

| Target | Formula |
|---|---|
| `skill.athletics` | `@item.speedRank.jump` |
| `ac` | `@item.speedRank.dodge` |
| `speedRankAttack` | `@item.speedRank.attack` |
| `allSpeeds` | `@item.speedRank.speed` |
| `skill.stealth` | `@item.speedRank.hide` |
| `ref` | `@item.speedRank.dodge` |

`speedRankAttack` is the module's own target: it adds to attack rolls but not to combat maneuvers.

### Effective level computation

1. If the actor has any immobilizing condition (`helpless`, `paralyzed`, `grappled`, `pinned`) → effective level = 0.
2. Otherwise, read PF1e's consolidated armor type from `data.armor.type` (numeric: 0 = none, 1 = light, 2 = medium, 3 = heavy).
3. Apply penalty: medium (type 2) → −1, heavy (type 3) → −3; subtract training weight and penalty buffs; clamp to 0.

Using `data.armor.type` (prepared by PF1e) instead of scanning items avoids the edge cases of `item.isActive` (zero quantity, zero HP, invalid container), and correctly aggregates the heaviest active armor across multiple equipped pieces.

### Table caps

Jump and Hide cap at +10 per the KOUSOKU table (rank 10 → +10, not +11). At rank 0 all values are explicitly 0 — no residual `+1` or `+5 ft` bonus.

### Base rank preservation

The base rank is stored in the buff's `maintenanceBuff` flag, written when the technique is performed. No
document is changed at runtime: the `pf1.rollData` listener reads the flag each time the buff is evaluated.

## Why this design was chosen

The previous event-driven approach (`createItem`, `updateItem`, `createActiveEffect`, `deleteActiveEffect`) mutated `system.level` on the buff document. It had several problems:

- **Stale rank after armor deletion** — `deleteItem` was not handled.
- **Rank 0 still granted bonuses** — `@item.level + 1` at level 0 = +1.
- **Armor detection gaps** — `system.equipped` alone does not match PF1e's `item.isActive`.
- **Multi-armor ordering bug** — early return on first medium armor could miss a later heavy armor.
- **No initial reconciliation** — actors already wearing armor on module load were not corrected.
- **Multi-client race** — two owners could each write `system.level` for the same event.

The roll-data approach eliminates all of these: no document mutations, no hooks beyond the single roll-data hook, and PF1e's own armor aggregation logic is reused automatically.

## PF1e API facts used

| Question | Answer |
|---|---|
| Hook for injecting buff roll data | `pf1.rollData(document, data)`; fires for actors, items and actions |
| PF1e consolidated armor category in roll data | `data.armor.type` (0 none, 1 light, 2 medium, 3 heavy) |
| How to detect an active condition | `actor.statuses?.has("conditionId")` |
| Does `grappled` add `immobilized`? | **No.** `paralyzed` adds `helpless`; `grappled` adds no secondary statuses. |
| Is `immobilized` a PF1e 12.1 condition? | **No.** |
