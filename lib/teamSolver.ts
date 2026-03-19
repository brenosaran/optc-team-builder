import { getDetails, getUnits } from "./optcData";
import { buildCaptainContext, computeSynergyScore } from "./synergyScore";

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

function parseCaptainMultiplier(raw: unknown): number {
  const text = flattenAbility(raw);
  if (!text) return 0;
  const matches = [...text.matchAll(/(\d+\.?\d*)x/gi)];
  if (matches.length > 0) return Math.max(...matches.map((m) => parseFloat(m[1])));
  if (/doubles/i.test(text)) return 2;
  return 1;
}

function findBestCaptain(
  candidateIds: string[]
): { id: string; multiplier: number } | null {
  const details = getDetails();
  const units = getUnits();

  type C = { id: string; multiplier: number; stars: number; cost: number };
  const candidates: C[] = [];

  for (const id of candidateIds) {
    const detail = details[id];
    const unit = units[id];
    if (!detail?.captain || !unit) continue;
    const text = flattenAbility(detail.captain as unknown).trim();
    if (!text) continue;
    const multiplier = parseCaptainMultiplier(detail.captain as unknown);
    const stars = parseInt(unit.stars, 10) || 0;
    candidates.push({ id, multiplier, stars, cost: unit.cost });
  }

  candidates.sort((a, b) => {
    if (b.multiplier !== a.multiplier) return b.multiplier - a.multiplier;
    if (b.stars !== a.stars) return b.stars - a.stars;
    if (b.cost !== a.cost) return b.cost - a.cost;
    return parseInt(b.id, 10) - parseInt(a.id, 10);
  });

  const best = candidates[0];
  return best ? { id: best.id, multiplier: best.multiplier } : null;
}

export interface TeamSuggestion {
  /** 6 slots: [captain, friend, sub1, sub2, sub3, sub4] */
  team: (string | null)[];
  captainMultiplier: number;
}

export interface SuggestRequest {
  boxIds: string[];
  /** Counter IDs sorted by match quality (best first); used to prioritise counters */
  counterIds: string[];
  /** Current team state — null slots are the ones the AI will fill */
  currentTeam: (string | null)[];
}

export function suggestTeam({
  boxIds,
  counterIds,
  currentTeam,
}: SuggestRequest): TeamSuggestion {
  const base: (string | null)[] = Array(6)
    .fill(null)
    .map((_, i) => currentTeam[i] ?? null);

  const result = [...base];
  const used = new Set<string>(base.filter((id): id is string => id !== null));

  const emptySlots: number[] = result
    .map((v, i) => (v === null ? i : -1))
    .filter((i) => i !== -1);

  let captainMultiplier = 0;

  // If captain slot (0) is already filled, read its multiplier
  if (result[0] !== null) {
    const detail = getDetails()[result[0]];
    if (detail?.captain) {
      captainMultiplier = parseCaptainMultiplier(detail.captain as unknown);
    }
  }

  // If captain slot is empty and first in queue, fill with best captain
  if (result[0] === null && emptySlots[0] === 0) {
    const available = boxIds.filter((id) => !used.has(id));
    const best = findBestCaptain(available);
    if (best) {
      result[0] = best.id;
      used.add(best.id);
      captainMultiplier = best.multiplier;
      emptySlots.shift();
    }
  }

  if (emptySlots.length === 0) return { team: result, captainMultiplier };

  // ── Build synergy context from the resolved captain ──────────────────────
  const captainId = result[0];
  const captainCtx = captainId ? buildCaptainContext(captainId) : null;
  const units = getUnits();

  const synergyOf = (id: string): number => {
    if (!captainCtx) return 0;
    const unit = units[id];
    return unit ? computeSynergyScore(unit, captainCtx) : 0;
  };

  // ── Score and rank all available box units ────────────────────────────────
  // Counter rank: lower index in counterIds = better counter (0-based position bonus)
  const counterRank = new Map<string, number>(
    counterIds.map((id, idx) => [id, counterIds.length - idx])
  );

  interface Candidate {
    id: string;
    counterRank: number;  // 0 = not a counter
    synergy: number;
    numericId: number;
  }

  const candidates: Candidate[] = boxIds
    .filter((id) => !used.has(id))
    .map((id) => ({
      id,
      counterRank: counterRank.get(id) ?? 0,
      synergy: synergyOf(id),
      numericId: parseInt(id, 10) || 0,
    }));

  // Sort: counters first (by rank desc) → synergy desc → recency desc
  candidates.sort((a, b) => {
    if (b.counterRank !== a.counterRank) return b.counterRank - a.counterRank;
    if (b.synergy !== a.synergy)         return b.synergy - a.synergy;
    return b.numericId - a.numericId;
  });

  // Fill empty slots in order
  for (const c of candidates) {
    if (emptySlots.length === 0) break;
    const slotIdx = emptySlots.shift()!;
    result[slotIdx] = c.id;
    used.add(c.id);
  }

  return { team: result, captainMultiplier };
}
