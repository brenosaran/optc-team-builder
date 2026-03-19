import { getDetails, getUnits } from "./optcData";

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
  return 1; // has captain text but no explicit multiplier
}

function hasSynergy(id: string): boolean {
  const detail = getDetails()[id];
  if (!detail) return false;
  const text = [
    flattenAbility(detail.captain as unknown),
    flattenAbility(detail.special as unknown),
    flattenAbility(detail.sailor?.base ?? ""),
    flattenAbility(detail.sailor?.level1 ?? ""),
  ]
    .join(" ")
    .toLowerCase();
  return /\borb\s+boost\b|\borbs?\s+beneficial\b|\batk\s+boost\b/i.test(text);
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
  /** Counter IDs sorted by match quality (best first) */
  counterIds: string[];
  /** Current team state — null slots are the ones the AI will fill */
  currentTeam: (string | null)[];
}

export function suggestTeam({
  boxIds,
  counterIds,
  currentTeam,
}: SuggestRequest): TeamSuggestion {
  // Pad/trim currentTeam to exactly 6 slots
  const base: (string | null)[] = Array(6)
    .fill(null)
    .map((_, i) => currentTeam[i] ?? null);

  const result = [...base];
  const used = new Set<string>(base.filter((id): id is string => id !== null));

  // Mutable queue of empty slot indices to fill
  const emptySlots: number[] = result
    .map((v, i) => (v === null ? i : -1))
    .filter((i) => i !== -1);

  let captainMultiplier = 0;

  // If captain slot (0) is already filled, get its multiplier
  if (result[0] !== null) {
    const detail = getDetails()[result[0]];
    if (detail?.captain) {
      captainMultiplier = parseCaptainMultiplier(detail.captain as unknown);
    }
  }

  // If captain slot is empty and is next in queue, fill it with best captain
  if (result[0] === null && emptySlots[0] === 0) {
    const available = boxIds.filter((id) => !used.has(id));
    const best = findBestCaptain(available);
    if (best) {
      result[0] = best.id;
      used.add(best.id);
      captainMultiplier = best.multiplier;
      emptySlots.shift(); // remove slot 0
    }
  }

  /** Fill the next available empty slot with id, if any remain */
  const tryAdd = (id: string): boolean => {
    if (used.has(id) || emptySlots.length === 0) return false;
    const slotIdx = emptySlots.shift()!;
    result[slotIdx] = id;
    used.add(id);
    return true;
  };

  // Step B: counters first
  for (const id of counterIds) {
    if (emptySlots.length === 0) break;
    tryAdd(id);
  }

  // Step C: synergy units
  if (emptySlots.length > 0) {
    for (const id of boxIds) {
      if (emptySlots.length === 0) break;
      if (!used.has(id) && hasSynergy(id)) tryAdd(id);
    }
  }

  // Fill any remaining slots with whatever is left in the box
  for (const id of boxIds) {
    if (emptySlots.length === 0) break;
    if (!used.has(id)) tryAdd(id);
  }

  return { team: result, captainMultiplier };
}
