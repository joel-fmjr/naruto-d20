/**
 * Stop PF1e 12.1 from losing its skill cache.
 *
 * Changing the `pf1.skills` setting clears `pf1.utils.packs.skills`, but
 * `generateSkillCache` then returns its old promise without storing the result,
 * so the cache stays null until a reload. PF1e's own world migration changes
 * that setting in worlds with background skills, and every actor then fails to
 * migrate. Keeping the previous cache avoids it; newly added skill packs show
 * up after a reload, as PF1e already recommends. Remove once PF1e resets the
 * promise.
 *
 * @param {object} packs - `pf1.utils.packs`
 */
export function guardSkillCache(packs) {
  let cache = packs.skills;
  Object.defineProperty(packs, "skills", {
    configurable: true,
    enumerable: true,
    get: () => cache,
    set: (value) => {
      if (value) cache = value;
    },
  });
}
