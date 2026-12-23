import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { createFakeSheets } from "./support/fake-actor-sheets.mjs";

const hooks = {};
globalThis.Hooks = { on: (name, fn) => (hooks[name] ??= []).push(fn) };
globalThis.$ = (value) => (typeof value === "string" ? new FakeNode(value) : value);
globalThis.game = { i18n: { localize: (key) => key } };
globalThis.foundry = {
  applications: {
    handlebars: { renderTemplate: async (_path, data) => JSON.stringify(data) },
  },
};

/** Just enough jQuery for one inserted block and the place it goes to. */
class FakeNode {
  children = [];
  handlers = [];
  constructor(html, { quickActions = false } = {}) {
    this.html = html;
    this.quickActions = quickActions ? new FakeNode("quick-actions") : null;
    if (this.quickActions) {
      this.quickActions.owner = this;
      this.children.push(this.quickActions);
    }
  }
  get length() {
    return 1;
  }
  find(selector) {
    if (selector === ".quick-actions") return this.quickActions ?? { length: 0 };
    return { on: (event) => this.handlers.push(`${selector} ${event}`) };
  }
  insertBefore(node) {
    const siblings = node.owner.children;
    siblings.splice(siblings.indexOf(node), 0, this);
  }
  prepend(node) {
    this.children.unshift(node);
  }
  append(node) {
    this.children.push(node);
  }
}

const { onActorSheetPart } = await import("../scripts/ui/actor-sheet-parts.mjs");
const { registerSummaryStats, registerActorSettings } =
  await import("../scripts/features/actor-stats/summary-stats.mjs");

const settle = () => new Promise((resolve) => setImmediate(resolve));
const render = async (app, parts, context = { editable: true }) => {
  for (const fn of hooks.renderActorSheetPF ?? []) fn(app, {}, context, { parts });
  await settle();
};

beforeEach(() => {
  for (const name of Object.keys(hooks)) delete hooks[name];
});

describe("onActorSheetPart", () => {
  const seen = [];
  const app = { actor: { type: "character" }, parts: { chakra: "chakra-1", summary: "summary-1" } };

  beforeEach(() => {
    seen.length = 0;
    onActorSheetPart("chakra", (_app, $part) => seen.push($part));
  });

  it("runs once per redraw of that part, with the new element", async () => {
    globalThis.$ = (value) => value;
    await render(app, ["main", "summary", "chakra"]);
    await render(app, ["summary"]);
    await render({ ...app, parts: { chakra: "chakra-2" } }, ["chakra"]);
    assert.deepEqual(seen, ["chakra-1", "chakra-2"]);
    globalThis.$ = (value) => (typeof value === "string" ? new FakeNode(value) : value);
  });

  it("ignores a limited sheet that still remembers the old part", async () => {
    await render(app, ["limited"]);
    assert.deepEqual(seen, []);
  });

  it("ignores actors that are not characters or NPCs", async () => {
    await render({ ...app, actor: { type: "vehicle" } }, ["chakra"]);
    assert.deepEqual(seen, []);
  });
});

describe("Hero Statistics", () => {
  const flags = { "naruto-d20": { actionPoints: 3 } };
  const blocks = (part) => part.children.filter((node) => node.html.startsWith("{"));
  let sheet;
  let countAtFocus;

  /** Foundry's order: draw the parts, put them in the window (restoring focus), then the hook. */
  const redraw = async (drawn, context = { editable: true }) => {
    sheet.drawn = drawn;
    const parts = Object.keys(drawn);
    const result = await sheet._renderHTML(context, { parts });
    countAtFocus = result.summary ? blocks(result.summary).length : null;
    sheet._replaceHTML(result);
    await render(sheet, parts, context);
  };

  beforeEach(() => {
    const sheets = createFakeSheets();
    globalThis.pf1 = { applications: { actor: sheets } };
    registerSummaryStats();
    sheet = new sheets.NPCSheetPF({ type: "npc", flags });
  });

  it("is in Summary before Foundry restores the focused field", async () => {
    await redraw({ summary: new FakeNode("summary", { quickActions: true }) });
    assert.equal(countAtFocus, 1);
  });

  it("goes before Quick Actions, once per redraw of Summary", async () => {
    for (const others of [{ main: "main", chakra: "chakra" }, {}]) {
      const part = new FakeNode("summary", { quickActions: true });
      await redraw({ ...others, summary: part });
      assert.equal(blocks(part).length, 1);
      assert.equal(part.children.indexOf(part.quickActions), 1);
      assert.deepEqual(blocks(part)[0].handlers, [".naruto-action-point-roll click"]);
      assert.deepEqual(JSON.parse(blocks(part)[0].html), { flags, editable: true });
    }
  });

  it("goes first where there are no Quick Actions (NPC Lite)", async () => {
    const part = new FakeNode("summary");
    part.children.push(new FakeNode("health"));
    await redraw({ summary: part });
    assert.equal(part.children.indexOf(blocks(part)[0]), 0);
  });

  it("leaves the sheet to render when its template fails", async (t) => {
    const failure = new Error("bad template");
    t.mock.method(foundry.applications.handlebars, "renderTemplate", async () => {
      throw failure;
    });
    const logged = t.mock.method(console, "error", () => {});
    const part = new FakeNode("summary");
    sheet.drawn = { main: "main", summary: part };

    const result = await sheet._renderHTML({ editable: true }, { parts: ["main", "summary"] });

    assert.deepEqual(result, { main: "main", summary: part });
    assert.equal(blocks(part).length, 0);
    assert.equal(logged.mock.callCount(), 1);
    assert.match(logged.mock.calls[0].arguments[0], /^naruto-d20 \| /);
    assert.equal(logged.mock.calls[0].arguments[1], failure);
  });

  it("is not added again when another part is redrawn", async () => {
    const part = new FakeNode("summary");
    await redraw({ summary: part });
    await redraw({ chakra: "chakra" });
    assert.equal(blocks(part).length, 1);
  });

  it("tells the template when the sheet is read-only", async () => {
    const part = new FakeNode("summary");
    await redraw({ summary: part }, { editable: false });
    assert.equal(JSON.parse(blocks(part)[0].html).editable, false);
  });
});

describe("Has Chakra setting", () => {
  const settingsHtml = (flags, isEditable = true) => {
    registerActorSettings();
    const added = [];
    const main = { insertAdjacentHTML: (_where, html) => added.push(html) };
    const [hook] = hooks.renderCharacterSettingsPF;
    hook({ actor: { type: "character", flags }, isEditable, parts: { main } });
    assert.equal(added.length, 1);
    return added[0].match(/<input[^>]*>/)[0];
  };

  it("is saved by the settings form, and is on unless turned off", () => {
    assert.match(settingsHtml({}), /name="flags\.naruto-d20\.hasChakra" checked/);
    assert.doesNotMatch(settingsHtml({ "naruto-d20": { hasChakra: false } }), /checked/);
  });

  it("is disabled for who cannot edit", () => {
    assert.match(settingsHtml({}, false), /disabled/);
    assert.doesNotMatch(settingsHtml({}), /disabled/);
  });
});
