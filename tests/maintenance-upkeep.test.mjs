import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { beforeEach, describe, it } from "node:test";

import { MODULE_ID } from "../scripts/core/constants.mjs";
import { resolveTechniqueBuffContext } from "../scripts/features/automation/buffs/application.mjs";
import * as maintenance from "../scripts/features/automation/maintenance/buffs.mjs";
import { refreshMaintenanceBuff } from "../scripts/features/automation/maintenance/turn-maintenance.mjs";

const FLAG = `flags.${MODULE_ID}.maintenanceBuff`;
const rank = (name) => {
  const dir = "packs/_source/techniques";
  const file = readdirSync(dir).find((f) => f.startsWith(name.replace(" ", "_")));
  return { ...JSON.parse(readFileSync(`${dir}/${file}`, "utf8")), id: "tech" };
};

describe("rank mastery free rounds", () => {
  beforeEach(() => {
    globalThis.game = { combat: { round: 4 } };
  });

  it("starts rank 5 with five free rounds, or its own cadence when paid", () => {
    const item = rank("GODAN JOURYOKU");
    const interval = (options) =>
      resolveTechniqueBuffContext(item, options).maintenanceBuff.interval;
    assert.equal(interval({ freeUse: true }), 5);
    assert.equal(interval(), 1);
  });

  it("keeps the five-round cadence of the lower ranks either way", () => {
    const item = rank("SHODAN KOUSOKU");
    for (const freeUse of [true, false]) {
      assert.equal(resolveTechniqueBuffContext(item, { freeUse }).maintenanceBuff.interval, 5);
    }
  });

  it("stores the renewed interval on the buff, then returns to the paid one", async () => {
    const updates = [];
    const buff = {
      flags: { [MODULE_ID]: { maintenanceBuff: { model: "toggle", startRound: 3, interval: 1 } } },
      update: async (data) => updates.push(data),
    };
    const actor = { items: new Map([["buff", buff]]) };
    await refreshMaintenanceBuff(actor, "buff", 5);
    await refreshMaintenanceBuff(actor, "buff", 1);
    assert.deepEqual(
      updates.map((u) => [u[`${FLAG}.startRound`], u[`${FLAG}.interval`]]),
      [
        [4, 5],
        [4, 1],
      ],
    );
  });
});

describe("upkeep resource choices on the technique sheet", () => {
  const choices = maintenance.MAINTENANCE_RESOURCE_LABELS ?? {};

  it("offers every resource used by the compendium, so saving never erases it", () => {
    const dir = "packs/_source/techniques";
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
      const { name, system } = JSON.parse(readFileSync(`${dir}/${file}`, "utf8"));
      const upkeep = system?.automation?.maintenance;
      if (upkeep?.enabled) assert.ok(upkeep.resource in choices, `${name}: ${upkeep.resource}`);
    }
  });

  it("has a translated label for each choice", () => {
    assert.ok(Object.keys(choices).length);
    for (const lang of ["en", "pt-BR"]) {
      const json = JSON.parse(readFileSync(`lang/${lang}.json`, "utf8"));
      for (const key of Object.values(choices)) {
        const label = json[key] ?? key.split(".").reduce((o, k) => o?.[k], json);
        assert.equal(typeof label, "string", `${lang}: ${key}`);
      }
    }
  });
});
