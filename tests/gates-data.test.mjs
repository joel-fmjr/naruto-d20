import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";

const read = (pack, name) => {
  const dir = `packs/_source/${pack}`;
  const file = readdirSync(dir).find((f) => f.startsWith(name));
  return JSON.parse(readFileSync(`${dir}/${file}`, "utf8")).system;
};

// From each Gate's text: damage per round, temporary Chakra on opening, and gained each round.
for (const [name, damage, opening, perRound] of [
  ["SEI_MON_KAI", 4, 8, ""],
  ["SHOU_MON_KAI", 5, 12, ""],
  ["TO_MON_KAI", 6, 16, ""],
  ["KEI_MON_KAI", 7, 20, "3"],
  ["KYO_MON_KAI", 8, 24, ""],
]) {
  describe(name, () => {
    const { automation, actions, description } = read("techniques", name);
    const upkeep = automation?.maintenance ?? {};

    it("takes the damage in its text, one less at the fifth mastery step", () => {
      assert.match(description.value, new RegExp(`${damage} damage per round`));
      assert.match(description.value, new RegExp(`damage taken to ${damage - 1} per round`));
      assert.deepEqual(
        [upkeep.enabled, upkeep.resource, upkeep.policy, upkeep.cost],
        [true, "hp", "forced", `${damage} - floor(@mastery / 5)`],
      );
    });

    it("gives the temporary Chakra in its text", () => {
      const changes = Object.values(read("technique-buffs", name).changes);
      const grants = changes.filter((c) => c.target === "temporaryChakra").map((c) => c.formula);
      assert.deepEqual(grants, [String(opening)]);
      assert.equal(upkeep.tempChakra ?? "", perRound);
    });

    it("lasts one round per level, like the Initial Gate", () => {
      const [action] = Object.values(actions);
      assert.deepEqual(action.duration, { units: "round", value: "@cl" });
    });
  });
}
