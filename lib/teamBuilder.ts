import { getDetails, getUnits, getDrops } from "./optcData";
import type { Unit } from "./optcData";
import { buildCaptainContext, computeSynergyScore } from "./synergyScore";

// ─────────────────────────────────────────────────────────────────────────────
// Mechanic search-term dictionary
// Keys = display names used in the UI <select>.
// Values = text fragments searched in ability descriptions (case-insensitive).
// ─────────────────────────────────────────────────────────────────────────────
const MECHANIC_SEARCH_TERMS: Record<string, string[]> = {
  // Crew debuffs
  "Bind":          ["bind"],
  "Despair":       ["despair"],
  "Paralysis":     ["paralysis"],
  "Special Bind":  ["special bind", "silence"],
  "ATK Down":      ["ATK down", "attack down", "decreased attack"],
  "RCV Down":      ["RCV down", "recovery down", "decreased recovery"],
  "Blindness":     ["blindness", "blind"],
  "Burn":          ["burn"],
  "Slot Bind":     ["slot bind"],
  // Enemy buffs
  "Damage Reduction":    ["percent damage reduction", "damage reduction", "rainbow shield"],
  "Threshold Reduction": ["threshold damage reduction", "damage threshold", "threshold reduction"],
  "Barrier":             ["barrier", "damage barrier"],
  "DEF Up":              ["DEF up", "defense up", "increased defense"],
  "Resilience":          ["resilience"],
  "Enrage":              ["enrage"],
};

function getSearchTerms(mechanic: string): string[] {
  return MECHANIC_SEARCH_TERMS[mechanic] ?? [mechanic];
}

// ─────────────────────────────────────────────────────────────────────────────
// Text utilities
// ─────────────────────────────────────────────────────────────────────────────

/** Collapse all whitespace (including newlines) to a single space. */
function normalize(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** Flatten any ability value (string / array / object) into plain text. */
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

/** Only use the three crew-effect tiers of the sailor object. */
function flattenSailor(sailor: Record<string, string> | undefined): string {
  if (!sailor) return "";
  return ["base", "level1", "level2"]
    .map((k) => sailor[k] ?? "")
    .join(" ")
    .trim();
}

// ─────────────────────────────────────────────────────────────────────────────
// Clause parser
// ─────────────────────────────────────────────────────────────────────────────

export type Source = "special" | "captain" | "sailor";
export type Tier   = "S" | "A" | "B";

interface Clause {
  isReduction:  boolean;
  target:       string;
  turns:        number | null;
  isConditional: boolean;
  /** True when the removal text contained "completely" before stripping. */
  isComplete:   boolean;
  source:       Source;
}

/**
 * Parse all action clauses from a raw ability string.
 *
 * Handles:
 *   Reduction — "Reduces/Cuts [target] by N turns"
 *   Removal   — "Removes/Clears/Nullifies/Prevents/Blocks/Breaks/Negates [target]"
 *
 * Tier hints captured:
 *   - turns = 99 or "completely" → Tier S
 *   - turns ≥ 5                  → Tier A
 *   - turns < 5 / conditional    → Tier B
 */
function parseClauses(raw: string, source: Source): Clause[] {
  const text = normalize(raw);
  const clauses: Clause[] = [];

  for (const sentence of text.split(/[.;]/)) {
    const s = sentence.trim();
    if (!s) continue;

    const isConditional = /\b(?:if|when)\b/i.test(s);

    // Reduction: "Reduces/Cuts [target] by N turns"
    for (const m of s.matchAll(
      /(?:reduces?|cuts?)\s+(.+?)\s+(?:duration\s+)?by\s+(\d+)\s+turns?/gi
    )) {
      clauses.push({
        isReduction: true,
        target: m[1],
        turns: parseInt(m[2], 10),
        isConditional,
        isComplete: false,
        source,
      });
    }

    // Removal: detect "completely" BEFORE stripping it
    for (const m of s.matchAll(
      /(?:removes?|nullif(?:ies|y)|clears?|protects?\s+against|blocks?|breaks?|negates?)\s+(.+)/gi
    )) {
      const raw_target = m[1];
      const isComplete = /\bcompletely\b/i.test(raw_target);
      const target = raw_target
        .replace(/\s+completely\b.*/i, "")
        .replace(/\s+for\s+\d+\s+turns?.*/i, "")
        .trim();
      if (target) {
        clauses.push({
          isReduction: false,
          target,
          turns: null,
          isConditional,
          isComplete,
          source,
        });
      }
    }
  }

  return clauses;
}

// ─────────────────────────────────────────────────────────────────────────────
// Tier assignment
// ─────────────────────────────────────────────────────────────────────────────

/** Rate a single clause that has already matched a mechanic. */
function clauseTier(clause: Clause): Tier {
  if (clause.isReduction) {
    if (clause.turns !== null && clause.turns >= 99) return "S";
    if (clause.turns !== null && clause.turns >= 5)  return "A";
    return "B";
  }
  // Removal clause
  if (clause.isComplete && !clause.isConditional) return "S";
  if (!clause.isConditional)                       return "A";
  if (clause.isComplete)                           return "A"; // complete but conditional
  return "B";
}

const TIER_RANK: Record<Tier, number> = { S: 2, A: 1, B: 0 };

function bestTier(a: Tier, b: Tier): Tier {
  return TIER_RANK[a] >= TIER_RANK[b] ? a : b;
}

// ─────────────────────────────────────────────────────────────────────────────
// Shared match helper
// ─────────────────────────────────────────────────────────────────────────────

function targetContains(target: string, mechanic: string): boolean {
  const terms = getSearchTerms(mechanic);
  const t = target.toLowerCase();
  return terms.some((term) => t.includes(term.toLowerCase()));
}

interface ReqMatch {
  reqIndex:    number;
  satisfied:   boolean;
  conditional: boolean; // true when only conditional clauses satisfy
  bestClause:  Clause;
  tier:        Tier;
}

/** Evaluate all requirements against a prebuilt clause list. */
function matchRequirements(
  allClauses: Clause[],
  requirements: Requirement[]
): ReqMatch[] {
  const matches: ReqMatch[] = [];

  for (let i = 0; i < requirements.length; i++) {
    const { mechanic, turns } = requirements[i];

    let bestClause: Clause | null = null;
    let unconditionalTier: Tier | null = null;
    let conditionalTier:   Tier | null = null;

    for (const clause of allClauses) {
      if (!targetContains(clause.target, mechanic)) continue;
      const turnsOk =
        !clause.isReduction ||
        turns === 0 ||
        (clause.turns !== null && clause.turns >= turns);
      if (!turnsOk) continue;

      const t = clauseTier(clause);

      if (clause.isConditional) {
        if (conditionalTier === null || TIER_RANK[t] > TIER_RANK[conditionalTier]) {
          conditionalTier = t;
          if (!bestClause || clause.isConditional) bestClause = clause;
        }
      } else {
        if (unconditionalTier === null || TIER_RANK[t] > TIER_RANK[unconditionalTier]) {
          unconditionalTier = t;
          bestClause = clause; // unconditional always wins
        }
      }
    }

    const satisfied = !!(unconditionalTier || conditionalTier);
    if (!satisfied) continue;

    const conditional = !unconditionalTier; // only conditional worked
    const tier = unconditionalTier ?? conditionalTier!;

    matches.push({
      reqIndex: i,
      satisfied: true,
      conditional,
      bestClause: bestClause!,
      tier,
    });
  }

  return matches;
}

// ─────────────────────────────────────────────────────────────────────────────
// Public types
// ─────────────────────────────────────────────────────────────────────────────

export interface Requirement {
  mechanic: string;
  turns:    number;
}

export interface FilterRequest {
  boxIds:       string[];
  requirements: Requirement[];
}

export interface MatchResult {
  id:                   string;
  matchedRequirements:  number[];
  sources:              Source[];
  isConditional:        boolean;
  /** Best tier achieved across all matched requirements. */
  tier:                 Tier;
}

// ─────────────────────────────────────────────────────────────────────────────
// findCounters — box filter
// ─────────────────────────────────────────────────────────────────────────────

export function findCounters({ boxIds, requirements }: FilterRequest): MatchResult[] {
  const details = getDetails();
  const results: MatchResult[] = [];

  for (const id of boxIds) {
    const detail = details[id];
    if (!detail) continue;

    const allClauses: Clause[] = [
      ...parseClauses(flattenAbility(detail.special as unknown), "special"),
      ...parseClauses(flattenAbility(detail.captain as unknown), "captain"),
      ...parseClauses(flattenSailor(detail.sailor), "sailor"),
    ];

    const matches = matchRequirements(allClauses, requirements);
    if (matches.length === 0) continue;

    const sourcesSet = new Set<Source>();
    let unitTier: Tier = "B";
    let unitIsConditional = true; // set to false if any req is unconditional

    for (const m of matches) {
      sourcesSet.add(m.bestClause.source);
      unitTier = bestTier(unitTier, m.tier);
      if (!m.conditional) unitIsConditional = false;
    }

    results.push({
      id,
      matchedRequirements: matches.map((m) => m.reqIndex),
      sources: [...sourcesSet],
      isConditional: unitIsConditional,
      tier: unitTier,
    });
  }

  return results;
}

// ─────────────────────────────────────────────────────────────────────────────
// Farm Suggestions
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A unit is "farmable" when it has a known drop location in drops.json
 * (sourced from the official optc-db drops database).
 * Dual/VS sub-characters (compound IDs like "1983-1") are excluded.
 */
function isFarmable(unit: Unit): boolean {
  if (unit.id.includes("-")) return false; // Dual/VS sub-character
  return !!getDrops()[unit.id];
}

/** Official drop location from drops.json, or fallback label. */
function dropLocationLabel(unit: Unit): string {
  return getDrops()[unit.id] ?? "Rare Recruit / Tavern Only";
}

/** Human-readable justification for a matched clause. */
function buildJustification(mechanic: string, clause: Clause, tier: Tier): string {
  const src  = { special: "Special", captain: "Capitão", sailor: "Tripulante" }[clause.source];
  const cond = clause.isConditional ? " (condicional)" : "";
  const tierTag = `[Tier ${tier}]`;

  if (clause.isReduction && clause.turns !== null) {
    return `${tierTag} Reduz ${mechanic} em ${clause.turns} turno(s) via ${src}${cond}`;
  }
  const how = clause.isComplete ? "completamente" : "";
  return `${tierTag} Remove ${mechanic} ${how} via ${src}${cond}`.replace(/\s{2,}/g, " ").trim();
}

export interface FarmSuggestion {
  unit:                 Unit;
  matchedRequirements:  number[];
  sources:              Source[];
  isConditional:        boolean;
  tier:                 Tier;
  justifications:       string[];
  dropLocation:         string;
  /** Synergy score relative to the current captain (0 = no captain or no match). */
  synergyScore:         number;
}

export interface FarmRequest {
  boxIds:       string[];
  requirements: Requirement[];
  /** ID of the captain currently in the team (slot 0), if any. */
  captainId?:   string;
}

/**
 * Find farmable units NOT in the user's box that satisfy the phase requirements.
 * Returns up to 10 results, sorted by Tier (S→A→B) then by ID descending.
 */
export function findFarmSuggestions({
  boxIds,
  requirements,
  captainId,
}: FarmRequest): FarmSuggestion[] {
  const details    = getDetails();
  const units      = getUnits();
  const boxSet     = new Set(boxIds);
  const captainCtx = captainId ? buildCaptainContext(captainId) : null;

  const results: FarmSuggestion[] = [];

  for (const [id, unit] of Object.entries(units)) {
    if (boxSet.has(id)) continue;
    if (!isFarmable(unit)) continue;

    const detail = details[id];
    if (!detail) continue;

    const allClauses: Clause[] = [
      ...parseClauses(flattenAbility(detail.special as unknown), "special"),
      ...parseClauses(flattenAbility(detail.captain as unknown), "captain"),
      ...parseClauses(flattenSailor(detail.sailor), "sailor"),
    ];
    if (allClauses.length === 0) continue;

    const matches = matchRequirements(allClauses, requirements);
    if (matches.length === 0) continue;

    const sourcesSet = new Set<Source>();
    let unitTier: Tier = "B";
    let unitIsConditional = true;
    const justifications: string[] = [];

    for (const m of matches) {
      sourcesSet.add(m.bestClause.source);
      unitTier = bestTier(unitTier, m.tier);
      if (!m.conditional) unitIsConditional = false;
      justifications.push(buildJustification(requirements[m.reqIndex].mechanic, m.bestClause, m.tier));
    }

    const synergyScore = captainCtx ? computeSynergyScore(unit, captainCtx) : 0;
    results.push({
      unit,
      matchedRequirements: matches.map((m) => m.reqIndex),
      sources: [...sourcesSet],
      isConditional: unitIsConditional,
      tier: unitTier,
      justifications,
      dropLocation: dropLocationLabel(unit),
      synergyScore,
    });
  }

  // Sort: Tier (S→A→B) → synergyScore desc → ID desc
  results.sort((a, b) => {
    const td = TIER_RANK[b.tier] - TIER_RANK[a.tier];
    if (td !== 0) return td;
    if (b.synergyScore !== a.synergyScore) return b.synergyScore - a.synergyScore;
    return parseInt(b.unit.id, 10) - parseInt(a.unit.id, 10);
  });

  return results.slice(0, 10);
}
