import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { registerChakraConditions } from "../scripts/features/chakra/conditions.mjs";

const previous = {};

beforeEach(() => {
  for (const key of ["pf1", "game", "CONFIG"]) previous[key] = globalThis[key];

  // Same shape as Condition#toStatusEffect in PF1e 11.11.
  const conditions = new Map();
  conditions.register = (_namespace, id, data) =>
    conditions.set(id, {
      toStatusEffect: () => ({ id, name: data.name, img: data.texture, hud: data.hud }),
    });

  globalThis.pf1 = { registry: { conditions } };
  globalThis.game = { i18n: { localize: (key) => key } };
  // PF1e has already built this list when pf1PostInit fires.
  globalThis.CONFIG = { statusEffects: [{ id: "fatigued" }] };
});

afterEach(() => {
  Object.assign(globalThis, previous);
});

const statusIds = () => CONFIG.statusEffects.map((status) => status.id);

test("adds the chakra conditions to the status list the token HUD reads", () => {
  registerChakraConditions();
  assert.deepEqual(statusIds(), ["fatigued", "lowReserves", "chakraDepletion"]);
  assert.equal(CONFIG.statusEffects[1].img, "icons/svg/daze.svg");
});

test("does not duplicate a condition that is already listed", () => {
  CONFIG.statusEffects.push({ id: "lowReserves" });
  registerChakraConditions();
  assert.deepEqual(statusIds(), ["fatigued", "lowReserves", "chakraDepletion"]);
});
