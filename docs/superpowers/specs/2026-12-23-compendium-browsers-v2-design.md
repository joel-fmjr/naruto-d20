# Technique and feat browsers on PF1e's compendium browser (3.1)

## Intent

The technique and feat browsers are the module's last Application V1 windows. Foundry warns about it, and
V1 stops working in v16. PF1e 12.1 has a V2 browser that modules can extend, so ours become subclasses of it
instead of a second implementation of the same window.

**Goals:** no deprecation warning; the look and tools of PF1e's browsers; less code of our own.

**Non-goals:** other packs or world items in the list; new filters; the version bump and the release.

**Anti-goals:** losing a behavior listed under "What stays"; patching PF1e's class.

## Approaches

| | Trade-off |
|---|---|
| **A. Extend `pf1.applications.compendiumBrowser.CompendiumBrowser`** (picked by the user) | Gains sorting, grid/list views, import and lazy loading, and drops most of our CSS. Looks a little different, search becomes fuzzy, and we depend on PF1e's class. |
| B. Port our template to ApplicationV2 | Smallest visual change, but we keep maintaining layout, filters and search. |

## What stays

- Opening from a rank header or a feat section starts filtered by that rank or type, with an empty search.
- Filters: discipline, rank, complexity, special and components for techniques; type and ability
  type for feats. The feats' discipline filter was dropped: no feat has that field filled. Choices inside a group combine with OR, groups combine with AND.
- Rows drag to the sheet as `{ type: "Item", uuid }`, and clicking one opens its sheet.
- Empathy mode shows the cost of each technique and a control that learns it for the actor.
- Only our own pack is listed, even if PF1e's settings hide it. A missing pack shows the current warning.

## Design

`pf1` does not exist when our files load, so the classes come from factories, as with the technique sheet.

- **Filters:** small subclasses of PF1e's `CheckboxFilter`, each with a unique `id`. Special and components
  read several boolean fields, so they override `_getValue` and use the OR operator. The feat type filter is
  PF1e's own `FeatTypeFilter`.
- **Shared base:** accepts one pack (`isPackIncluded`), yields no world items (`generateWorldIndex`), and
  ignores the world's default source filter, which our browsers do not have (`_applyFilterOptions`). CSS
  hides the "include world content" box, which would do nothing.
- **Rows:** rank and discipline, or feat type, go in the `details` that PF1e's row already
  renders. No template of ours.
- **Opening:** one window each for techniques and feats. Opening again resets search and filters and applies
  the new ones.
- **Empathy mode:** a subclass with one window per actor (`openActorWindow`). The cost is one more `details`
  entry, styled as a button. `_onClickEntry` learns the technique when the click lands on it, which also
  covers rows loaded while scrolling.

**Removed:** `templates/apps/technique-browser.hbs`, `templates/apps/feat-browser.hbs`,
`scripts/ui/browser-shared.mjs` in its current form, the layout CSS and its test.

## Checks

- Unit tests with fakes: each filter, the pack restriction, row details, opening filters, Empathy click.
- In Foundry, in a disposable v14 world: the "Browsers" section of `docs/manual-qa.md`, plus Empathy mode,
  scrolling past 100 rows, reopening with another rank, and no deprecation warning in the console.
- `CLAUDE.md`, `AGENTS.md`, `docs/manual-qa.md` and the changelog describe the new browsers.

## Left to the builder

File layout, detail labels and the style of the Empathy control.
