import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { computeTapReservesDC } from "../scripts/features/chakra/tap-reserves-dc.mjs";

describe("computeTapReservesDC", () => {
  it("is 10 + chakra tapped by default", () => {
    assert.equal(computeTapReservesDC(5), 15);
  });
  it("applies half-seal and hand-seal reductions", () => {
    assert.equal(computeTapReservesDC(5, "half"), 13);
    assert.equal(computeTapReservesDC(5, "hand"), 10);
  });
  it("adds 5 for a swift action", () => {
    assert.equal(computeTapReservesDC(5, "none", true), 20);
    assert.equal(computeTapReservesDC(5, "hand", true), 15);
  });
});
