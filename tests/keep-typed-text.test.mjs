import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { registerTypedTextKeeping } from "../scripts/ui/keep-typed-text.mjs";

const POOL = "flags.naruto-d20.chakra.pool.value";

class FakeInput extends EventTarget {
  constructor(name, saved) {
    super();
    Object.assign(this, { name, value: saved, defaultValue: saved, selection: null, commits: [] });
    this.addEventListener("change", () => this.commits.push(this.value));
  }
  type(text) {
    this.value = text;
    this.selection = [text.length, text.length];
  }
  get selectionStart() {
    return this.selection?.[0] ?? null;
  }
  get selectionEnd() {
    return this.selection?.[1] ?? null;
  }
  setSelectionRange(...range) {
    this.selection = range;
  }
  leave() {
    this.dispatchEvent(new Event("focusout"));
  }
}

/** A sheet part holding one field, which has the focus. */
const partWith = (field) => ({
  querySelector: (selector) =>
    selector === "input:focus" || selector === `input[name="${field.name}"]` ? field : null,
});

describe("text being typed when the sheet is redrawn", () => {
  let sheet, order;
  beforeEach(() => {
    order = [];
    class BaseCharacterSheetPF {
      _preSyncPartState() {
        order.push("before");
      }
      async _syncPartState() {
        order.push("after");
      }
    }
    globalThis.pf1 = { applications: { actor: { abstract: { BaseCharacterSheetPF } } } };
    registerTypedTextKeeping();
    sheet = new BaseCharacterSheetPF();
  });
  /** Foundry's order. Removing the focused field makes the browser take the focus from it. */
  const redraw = async (field, saved = field.defaultValue) => {
    const next = new FakeInput(field.name, saved);
    const state = {};
    sheet._preSyncPartState("chakra", partWith(next), partWith(field), state);
    field.leave();
    await sheet._syncPartState("chakra", partWith(next), partWith(field), state);
    return next;
  };

  it("stays in the field, with the cursor in place, and is not saved yet", async () => {
    const field = new FakeInput(POOL, "53");
    field.type("4");
    const next = await redraw(field);
    assert.deepEqual([next.value, next.selection], ["4", [1, 1]]);
    assert.deepEqual([field.commits, next.commits], [[], []]);
    assert.deepEqual(order, ["before", "after"]);
  });

  it("is saved when the field is left, even without typing more", async () => {
    const field = new FakeInput(POOL, "53");
    field.type("41");
    const next = await redraw(field);
    next.leave();
    next.leave();
    assert.deepEqual(next.commits, ["41"]);
  });

  it("is saved once when the browser already reported the change", async () => {
    const field = new FakeInput(POOL, "53");
    field.type("4");
    const next = await redraw(field);
    next.type("41");
    next.dispatchEvent(new Event("change"));
    next.leave();
    assert.deepEqual(next.commits, ["41"]);
  });

  it("survives a second redraw without being saved half typed", async () => {
    const field = new FakeInput(POOL, "53");
    field.type("4");
    const second = await redraw(field);
    const third = await redraw(second);
    assert.deepEqual([third.value, second.commits], ["4", []]);
  });

  it("is not saved when it is already the saved value", async () => {
    const field = new FakeInput(POOL, "53");
    field.type("41");
    const next = await redraw(field, "41");
    next.leave();
    assert.deepEqual(next.commits, []);
  });

  it("does not hold back a new value in a field nobody typed in", async () => {
    const next = await redraw(new FakeInput(POOL, "53"), "40");
    assert.equal(next.value, "40");
  });

  it("is left to PF1e in its own fields", async () => {
    const field = new FakeInput("system.details.age", "20");
    field.type("2");
    assert.equal((await redraw(field)).value, "20");
  });
});
