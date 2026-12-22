import { MODULE_ID } from "./constants.mjs";

/**
 * Run registration steps in order, isolating failures: a step that throws is
 * logged by name and the remaining steps still run.
 *
 * @param {string} phase - Lifecycle phase, used in the log line.
 * @param {Record<string, () => void>} steps
 * @returns {string[]} Names of the steps that failed.
 */
export function runSteps(phase, steps) {
  const failed = [];
  for (const [name, step] of Object.entries(steps)) {
    try {
      step();
    } catch (err) {
      failed.push(name);
      console.error(`${MODULE_ID} | ${phase} | ${name} failed:`, err);
    }
  }
  return failed;
}
