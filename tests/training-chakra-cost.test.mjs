import test from "node:test";
import assert from "node:assert/strict";
import { trainingChakraCost } from "../scripts/data/training-progression.mjs";

test("training chakra cost rounds the total down", () => {
  const actor = { flags: { "naruto-d20": { chakra: { pool: { max: 53 } } } } };

  assert.equal(trainingChakraCost(actor, 1), 21);
  assert.equal(trainingChakraCost(actor, 4), 84);
  assert.equal(trainingChakraCost(actor, 0), 0);
});
