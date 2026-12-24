import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

const listeners = new Set();
globalThis.Hooks = {
  on: (name, fn) => name === "pf1.action.init" && listeners.add(fn),
  off: (_name, fn) => listeners.delete(fn),
};
const { useActionWithChanges } =
  await import("../scripts/features/techniques/action-use-adjustments.mjs");
const { clearPendingCastElements, getActiveElements, setPendingCastElements } =
  await import("../scripts/features/automation/maintenance/element-damage.mjs");

/** Two unlinked tokens of one actor share every ID, and only their UUIDs differ. */
const token = (n) => ({ id: "kawa", uuid: `Scene.s.Token.${n}.Actor.kawa`, items: [] });
const claw = (actor) => {
  const item = { id: "claw", actor };
  return { id: "attack", item };
};
/** What PF1e does when an attack starts, before its dialog opens. */
const start = (action) => {
  const actionUse = {
    action,
    item: action.item,
    actor: action.item.actor,
    shared: { action },
    bonus: 0,
  };
  for (const listener of [...listeners]) listener(actionUse);
  return actionUse;
};
const addBonus = (actionUse, cleanup) => {
  actionUse.bonus += 2;
  cleanup.push(() => (actionUse.bonus -= 2));
};

describe("an attack changed by a technique", () => {
  beforeEach(() => listeners.clear());

  it("is changed while it lasts, and given back afterwards", async () => {
    const action = claw(token(1));
    let used;
    const result = await useActionWithChanges(action, addBonus, async () => {
      used = start(action);
      assert.equal(used.bonus, 2);
      return "done";
    });
    assert.equal(result, "done");
    assert.equal(used.bonus, 0);
    assert.equal(listeners.size, 0);
  });

  it("leaves the attack of another token of the same actor alone", async () => {
    const action = claw(token(1));
    await useActionWithChanges(action, addBonus, async () => {
      assert.equal(start(claw(token(2))).bonus, 0, "before the technique's own attack starts");
      assert.equal(start(action).bonus, 2);
      assert.equal(start(claw(token(2))).bonus, 0, "while its dialog is open");
    });
  });

  it("is applied to one attack only", async () => {
    const action = claw(token(1));
    await useActionWithChanges(action, addBonus, async () => {
      start(action);
      assert.equal(start(action).bonus, 0);
    });
  });

  it("is given back when the attack fails", async () => {
    const action = claw(token(1));
    let used;
    const failing = useActionWithChanges(action, addBonus, async () => {
      used = start(action);
      throw new Error("failed");
    });
    await assert.rejects(failing, /failed/);
    assert.equal(used.bonus, 0);
    assert.equal(listeners.size, 0);
  });
});

describe("elements chosen for a technique", () => {
  it("belong to the token that is using it", () => {
    const technique = { id: "stance" };
    setPendingCastElements(token(1), technique, ["fire"]);
    assert.deepEqual(getActiveElements(token(1), technique), ["fire"]);
    assert.equal(getActiveElements(token(2), technique), null);
    clearPendingCastElements(token(1), technique);
    assert.equal(getActiveElements(token(1), technique), null);
  });
});
