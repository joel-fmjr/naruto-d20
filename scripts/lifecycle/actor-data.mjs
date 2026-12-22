import { onChangeTargets } from "../core/change-targets.mjs";
import {
  prepareBaseActorData,
  prepareDerivedActorData,
} from "../features/actor-stats/derived-data.mjs";

export function registerActorDataHooks() {
  Hooks.on("pf1.actor.prepareBaseData", (actor) => prepareBaseActorData(actor));
  Hooks.on("pf1.change.targets", onChangeTargets);
  Hooks.on("pf1.actor.prepareDerivedData", (actor) => prepareDerivedActorData(actor));
}
