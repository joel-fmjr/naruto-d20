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

/** jQuery's `find`, for a sheet with one field, which has the focus. */
const sheetWith = (field) => ({
  find: (selector) =>
    selector === "input:focus" || selector === `input[name="${field.name}"]` ? [field] : [],
});

describe("text being typed when the sheet is redrawn", () => {
  let sheet, replaced;
  beforeEach(() => {
    replaced = 0;
    class ActorSheetPF {
      /** Removing the focused field makes the browser take the focus from it. */
      _replaceHTML(element) {
        replaced++;
        element.find("input:focus")[0].leave();
      }
    }
    globalThis.pf1 = { applications: { actor: { ActorSheetPF } } };
    registerTypedTextKeeping();
    sheet = new ActorSheetPF();
  });
  const redraw = (field, saved = field.defaultValue) => {
    const next = new FakeInput(field.name, saved);
    sheet._replaceHTML(sheetWith(field), sheetWith(next));
    return next;
  };

  it("stays in the field, with the cursor in place, and is not saved yet", () => {
    const field = new FakeInput(POOL, "53");
    field.type("4");
    const next = redraw(field);
    assert.deepEqual([next.value, next.selection], ["4", [1, 1]]);
    assert.deepEqual([field.commits, next.commits], [[], []]);
    assert.equal(replaced, 1);
  });

  it("is saved when the field is left, even without typing more", () => {
    const field = new FakeInput(POOL, "53");
    field.type("41");
    const next = redraw(field);
    next.leave();
    next.leave();
    assert.deepEqual(next.commits, ["41"]);
  });

  it("is saved once when the browser already reported the change", () => {
    const field = new FakeInput(POOL, "53");
    field.type("4");
    const next = redraw(field);
    next.type("41");
    next.dispatchEvent(new Event("change"));
    next.leave();
    assert.deepEqual(next.commits, ["41"]);
  });

  it("survives a second redraw without being saved half typed", () => {
    const field = new FakeInput(POOL, "53");
    field.type("4");
    const second = redraw(field);
    const third = redraw(second);
    assert.deepEqual([third.value, second.commits], ["4", []]);
  });

  it("is not saved when it is already the saved value", () => {
    const field = new FakeInput(POOL, "53");
    field.type("41");
    const next = redraw(field, "41");
    next.leave();
    assert.deepEqual(next.commits, []);
  });

  it("does not hold back a new value in a field nobody typed in", () => {
    const next = redraw(new FakeInput(POOL, "53"), "40");
    assert.equal(next.value, "40");
  });

  it("is left to PF1e in its own fields", () => {
    const field = new FakeInput("system.details.age", "20");
    field.type("2");
    assert.equal(redraw(field).value, "20");
  });
});
