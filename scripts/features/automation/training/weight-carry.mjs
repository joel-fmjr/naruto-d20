import { getIgnoredTrainingWeightTotal } from "../../../data/training-weights.mjs";

let _patched = false;

export function registerTrainingWeightCarryPatch() {
  const ActorPF = globalThis.pf1?.documents?.ActorPF;
  if (!ActorPF) {
    console.error("Naruto D20 | ActorPF not found — training weight carry patch skipped");
    return;
  }
  if (_patched) return;

  if (!ActorPF.prototype.getCarriedWeight) {
    console.error(
      "Naruto D20 | ActorPF.getCarriedWeight not found — training weight carry patch skipped",
    );
    return;
  }

  const original = ActorPF.prototype.getCarriedWeight;
  ActorPF.prototype.getCarriedWeight = function patchedGetCarriedWeight(...args) {
    // Both in pounds: PF1e 12 no longer converts the carried weight here.
    return Math.max(0, original.apply(this, args) - getIgnoredTrainingWeightTotal(this));
  };

  _patched = true;
}
