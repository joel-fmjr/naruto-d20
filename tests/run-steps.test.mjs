import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { runSteps } from "../scripts/core/run-steps.mjs";

function captureErrors(fn) {
  const original = console.error;
  const calls = [];
  console.error = (...args) => calls.push(args);
  try {
    return { result: fn(), calls };
  } finally {
    console.error = original;
  }
}

describe("runSteps", () => {
  it("runs every step in order when one throws, and names the failure", () => {
    const ran = [];
    const boom = new Error("boom");
    const { result, calls } = captureErrors(() =>
      runSteps("init", {
        a: () => ran.push("a"),
        b: () => {
          throw boom;
        },
        c: () => ran.push("c"),
      }),
    );
    assert.deepEqual(ran, ["a", "c"]);
    assert.deepEqual(result, ["b"]);
    assert.equal(calls.length, 1);
    assert.match(calls[0][0], /naruto-d20 \| init \| b/);
    assert.equal(calls[0][1], boom);
  });

  it("returns an empty list when everything succeeds", () => {
    assert.deepEqual(runSteps("init", { a: () => {} }), []);
  });
});
