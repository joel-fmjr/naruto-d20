const SEAL_BONUS = { none: 0, half: 2, hand: 5 };
// Tapping reserves is a move action; +5 DC turns it into a swift action.
const SWIFT_DC_INCREASE = 5;

/** Tap Reserves DC: 10 + chakra tapped, −2 half-seal / −5 hand seal, +5 for a swift action. */
export function computeTapReservesDC(amount, seal = "none", swift = false) {
  return 10 + amount - (SEAL_BONUS[seal] ?? 0) + (swift ? SWIFT_DC_INCREASE : 0);
}
