# Compendium Browsers V2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace the two V1 browsers with subclasses of PF1e 12.1's compendium browser.

**Architecture:** `scripts/ui/browser-shared.mjs` holds the filter and one-pack browser factories. The technique
and feat files build their classes on first open, when `pf1` exists.

**Tech Stack:** Foundry 14.371, PF1e 12.1, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-23-compendium-browsers-v2-design.md`

## Global Constraints

- Branch `feat/browsers-v2`, local only. No push without the user's yes.
- The six commands of `CLAUDE.md` pass before each commit. Never commit rewritten `packs/` files.
- No patch on PF1e's classes. No V1 window.

## Review Focus

1. Reopening an open browser from another rank: old filters and the text in the search box are gone.
2. A world with default source filters set: our lists are not emptied and nothing is logged.
3. Rank 1 does not match ranks 10 to 15, though the index holds numbers and filters hold strings.
4. Clicking the Empathy cost learns the technique and does not open its sheet.
5. Our pack is missing: a warning, no exception.

### Task 1: Browsers

**Files:** rewrite `scripts/ui/browser-shared.mjs`, `scripts/features/techniques/browser.mjs`,
`scripts/ui/feat-browser.mjs`; modify `scripts/features/techniques/list.mjs`, `scripts/ui/feat-list.mjs`,
`scripts/lifecycle/init.mjs`, `styles/apps/technique-browser.css`, `lang/*.json`; delete both browser templates
and `tests/compendium-browser-styles.test.mjs`. Test: `tests/compendium-browsers.test.mjs`.

**Produces:** `openTechniqueBrowser({ rank })`, `openEmpathyBrowser(actor)`, `openFeatBrowser({ subType })`.

- [ ] Tests for the five Review Focus lines, each filter's matching, and the row details. Run: they fail.
- [ ] Implement. Run `npm test`: passes.
- [ ] Run the other five checks and commit.

### Task 2: Foundry

- [ ] In a new disposable v14 world, never `kaihou`: the spec's "Checks" list. Fix what fails, with a test.

### Task 3: Documents

- [ ] `CLAUDE.md`, `AGENTS.md`, `docs/manual-qa.md`, `CHANGELOG.md`. Run the six checks and commit.
