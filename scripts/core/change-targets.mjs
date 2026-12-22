import { BUFF_TARGETS } from "./flag-paths.mjs";

/**
 * Create the override entry PF1e's `Change#applyChange` writes to.
 *
 * PF1e 12.1 builds `actor.changeOverrides` only from its own targets and skips
 * any path without an entry, so targets added through `pf1.change.targets`
 * would be ignored. Remove this once PF1e builds the table from the hook.
 */
export function ensureChangeOverride(actor, path, bonusTypes) {
  const overrides = actor?.changeOverrides;
  if (!overrides || overrides[path]) return;
  const slots = () =>
    Object.fromEntries(bonusTypes.map((type) => [type, { value: null, sources: [] }]));
  overrides[path] = { add: slots(), set: slots() };
}

/** `pf1.change.targets` handler: map our buff targets to their flag paths. */
export function onChangeTargets(target, results, { actor } = {}) {
  const entry = BUFF_TARGETS[target];
  if (!entry) return;
  results.push(entry.path);
  ensureChangeOverride(actor, entry.path, Object.keys(pf1.config.bonusTypes));
}
