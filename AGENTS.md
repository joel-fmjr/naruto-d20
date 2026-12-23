# Repository Guidelines

## Project Structure & Module Organization

This is a Foundry VTT 14 module for Pathfinder 1e 12.1 or newer. Runtime code lives in `scripts/`. `scripts/main.mjs` is the Foundry entrypoint; lifecycle hook registration lives in `scripts/lifecycle/`; shared constants, flags, PF1e configuration and workarounds, and the public API live in `scripts/core/`; feature-owned code lives under `scripts/features/`; cross-feature UI helpers live in `scripts/ui/`; the one-time world migration lives in `scripts/migrations/`. Automated tests are in `tests/`. Handlebars templates are under `templates/`, styles are split by UI area under `styles/`, localization in `lang/`, and icons in `icons/`.

Compendium source JSON is under `packs/_source/`, one folder per pack listed in `module.json`. Packed LevelDB data under `packs/` is runtime output; do not hand-edit it. `README.md` is product-facing (features, install, no code paths). Contributor reference (manual QA, compendium packing, buff-changes reference) lives in `docs/`, architectural invariants in `CLAUDE.md`. Per-feature implementation/refactor notes live in the gitignored, local-only `dev-notes/` directory.

## Build, Test, and Development Commands

- `npm install` installs the Foundry CLI and the linters.
- `npm test` runs the automated tests in `tests/`.
- `npm run validate:imports` checks that every relative import resolves.
- `npm run validate:manifest` checks that every file listed in `module.json` exists.
- `npm run lint:js` and `npm run lint:css` run ESLint and Stylelint.
- `npm run pack` builds `packs/techniques/` from `packs/_source/techniques/`; `npm run pack:all` builds every pack.
- `npm run unpack` exports `packs/techniques/` into source JSON; use only when resyncing from in-app edits because it overwrites source files.
- `npm run add-actions -- --dry-run` previews generated technique actions; omit `--dry-run` to apply.
- `npm run validate:compendia` validates the source JSON of every pack and rejects data in the v11 format.

There is no build step. Edit `.mjs`, `.hbs`, `.css`, or JSON source files, then reload the browser with `F5`. Foundry rewrites files under `packs/` while a world is open: close the world and restore them before committing, unless you just packed them.

## Coding Style & Naming Conventions

Use JavaScript ESM with two-space indentation and semicolons. Prefer named exports and small modules grouped by responsibility. Keep constants in `scripts/core/constants.mjs`; build actor flag paths only through `scripts/core/flag-paths.mjs`. Do not concatenate `"naruto-d20"` flag paths at call sites.

Technique item data belongs in `item.system.*`. Actor module state belongs in `flags["naruto-d20"].*`, except deliberate PF1e integrations documented in `README.md` or `CLAUDE.md`.

## Testing Guidelines

Run `npm test`, `npm run validate:imports`, `npm run validate:compendia`, `npm run validate:manifest`, `npm run lint:js` and `npm run lint:css` before each commit; all must pass. Start a bug fix with a test that fails.

The tests use fakes of Foundry and PF1e, so they do not prove how PF1e behaves. Also check changes in Foundry VTT 14 with PF1e 12.1: reload the world, open an actor sheet, exercise the Chakra tab, technique sheets, rolls, and affected compendium entries. Use `docs/manual-qa.md` for release or large-PR validation. For compendium transforms, run dry-run first, review `git diff`, run `npm run validate:compendia`, then `npm run pack` and confirm the packed data loads.

## Commit & Pull Request Guidelines

Recent history uses short conventional-style subjects such as `feat(rest): ...`, `fix(tap-reserves): ...`, `docs: ...`, and `chore: ...`. Keep commits focused and mention the subsystem when helpful.
Unless the change is truly trivial, write a commit body that briefly explains the behavioral change and any notable scope or follow-up context.
This checkout is the `master` line; `2.x` holds Foundry 13 / PF1e 11.11 and `master` holds Foundry 14 / PF1e 12.1. Create feature branches off `master` and open pull requests against `master`. Always merge using **squash merge**, then delete the merged branch afterward. Never merge one line into the other; port fixes with `git cherry-pick -x` in a separate pull request.

Pull requests should describe the behavior change, list manual Foundry verification steps, link related issues, and include screenshots or clips for visible sheet/UI changes. Note any compendium packing performed.

## Agent-Specific Instructions

Before changing PF1e APIs, globals, `CONFIG.PF1` keys, or `system.*` paths, verify against the PF1e 12.1 source, as `CLAUDE.md` describes. Most of the API changed since 11.11, so do not trust older notes. Never open a Foundry 13 world in v14; work on a copy (`docs/world-migration-v3.md`). Treat `CLAUDE.md` as authoritative for hook order and architectural invariants.
