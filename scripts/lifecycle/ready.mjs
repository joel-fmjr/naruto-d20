import { runModuleMigrations } from "../migrations/index.mjs";

export function registerReadyHook() {
  // Fires after PF1e has finished its own world migration.
  Hooks.once("pf1.ready", runModuleMigrations);
}
