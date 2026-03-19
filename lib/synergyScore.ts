/**
 * synergyScore.ts
 * Analyses a captain and scores other units by how well they synergise.
 */

import { getDetails, getUnits } from "./optcData";
import type { Unit } from "./optcData";

// ─────────────────────────────────────────────────────────────────────────────
// Known constants
// ─────────────────────────────────────────────────────────────────────────────

const ALL_TYPES = ["STR", "DEX", "QCK", "PSY", "INT"] as const;

/**
 * Classes that appear in captain ability text.
 * Order matters: more specific first to avoid false substring matches.
 */
const ALL_CLASSES = [
  "Free Spirit",
  "Treasure Hunter",
  "Pirate King",
  "Powerhouse",
  "Cerebral",
  "Ambition",
  "Shooter",
  "Slasher",
  "Striker",
  "Fighter",
  "Driven",
  "Pirate",
  "Marine",
  "Navy",
] as const;

// ─────────────────────────────────────────────────────────────────────────────
// Captain context
// ─────────────────────────────────────────────────────────────────────────────

export interface CaptainContext {
  /** Raw unit record for the captain */
  captainUnit: Unit;
  /** Classes the captain belongs to */
  captainClasses: string[];
  /** Pure type of the captain (STR/DEX/etc.) */
  captainType: string;
  /** Types explicitly boosted by the captain ability */
  boostedTypes: string[];
  /** Classes explicitly boosted by the captain ability */
  boostedClasses: string[];
  /** True when the captain ability says "all characters" */
  boostsAll: boolean;
}

function flattenAbility(ability: unknown): string {
  if (typeof ability === "string") return ability;
  if (Array.isArray(ability)) return ability.map(flattenAbility).join(" ");
  if (ability !== null && typeof ability === "object") {
    return Object.values(ability as Record<string, unknown>)
      .map(flattenAbility)
      .join(" ");
  }
  return "";
}

/**
 * Build a CaptainContext for the given unit ID.
 * Returns null if the unit is not found.
 */
export function buildCaptainContext(captainId: string): CaptainContext | null {
  const unit = getUnits()[captainId];
  if (!unit) return null;

  const detail = getDetails()[captainId];
  const captainText = flattenAbility(detail?.captain as unknown);

  const captainClasses: string[] = Array.isArray(unit.class)
    ? unit.class
    : unit.class
    ? [unit.class]
    : [];

  // "all characters" → boosts every type
  const boostsAll = /\ball\s+characters\b/i.test(captainText);

  // Explicit [TYPE] references, e.g. [STR], [QCK]
  const boostedTypes: string[] = boostsAll
    ? [...ALL_TYPES]
    : ALL_TYPES.filter((t) => new RegExp(`\\[${t}\\]`, "i").test(captainText));

  // Class names mentioned in the captain ability text
  const boostedClasses: string[] = ALL_CLASSES.filter((c) =>
    new RegExp(`\\b${c}\\b`, "i").test(captainText)
  );

  return {
    captainUnit: unit,
    captainClasses,
    captainType: unit.type,
    boostedTypes,
    boostedClasses,
    boostsAll,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Synergy scoring
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Score how well a unit synergises with the active captain.
 *
 *   +10  unit shares a class with the captain's own classes OR boosted classes
 *   +10  unit's type is explicitly boosted by the captain ability
 *   + 5  unit is the same pure type as the captain
 *
 * Maximum: 25.  Score ≥ 10 → "great synergy".
 */
export function computeSynergyScore(unit: Unit, ctx: CaptainContext): number {
  let score = 0;

  const unitClasses: string[] = Array.isArray(unit.class)
    ? unit.class
    : unit.class
    ? [unit.class]
    : [];

  // Combined set of classes the captain belongs to + classes captain boosts
  const relevantClasses = new Set([
    ...ctx.captainClasses,
    ...ctx.boostedClasses,
  ]);

  // +10 — shared class
  if (unitClasses.some((c) => relevantClasses.has(c))) score += 10;

  // +10 — type boosted by captain ability
  if (ctx.boostsAll || ctx.boostedTypes.includes(unit.type)) score += 10;

  // +5 — same pure type as captain
  if (unit.type === ctx.captainType) score += 5;

  return score;
}
