"use client";

import { useEffect, useState } from "react";
import type { Unit, UnitDetail } from "@/lib/optcData";

const TYPE_COLORS: Record<string, string> = {
  STR: "bg-red-600",
  DEX: "bg-green-600",
  QCK: "bg-blue-600",
  PSY: "bg-yellow-500",
  INT: "bg-purple-600",
};

// Ability values can be string, staged array, or Dual/VS object
type AnyAbility = unknown;

function thumbnailUrl(id: string): string {
  const paddedId = String(parseInt(id, 10)).padStart(4, "0");
  return `/thumbnails/${paddedId}.png`;
}

/**
 * Renders an ability value safely as React elements.
 * Handles:
 *   - string        → plain paragraph
 *   - string[]      → one paragraph per entry
 *   - object        → labelled sections per key (Dual/VS character1/character2/combined)
 */
function renderAbility(ability: AnyAbility, depth = 0): React.ReactNode {
  if (!ability) return null;

  if (typeof ability === "string") {
    return (
      <p className="text-gray-300 text-sm leading-relaxed">{ability}</p>
    );
  }

  if (Array.isArray(ability)) {
    return (
      <div className="space-y-1">
        {ability.map((item, i) => (
          <div key={i}>{renderAbility(item, depth)}</div>
        ))}
      </div>
    );
  }

  if (typeof ability === "object") {
    const entries = Object.entries(ability as Record<string, unknown>);
    return (
      <div className="space-y-3">
        {entries.map(([key, val]) => (
          <div key={key}>
            <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-widest mb-0.5">
              {key}
            </p>
            {renderAbility(val, depth + 1)}
          </div>
        ))}
      </div>
    );
  }

  return null;
}

/** Header avatar — shows thumbnail; falls back to the coloured type square. */
function UnitImage({ unit, bg }: { unit: Unit; bg: string }) {
  const [failed, setFailed] = useState(false);

  if (!failed) {
    return (
      <img
        src={thumbnailUrl(unit.id)}
        alt={unit.name}
        className="w-20 h-20 rounded-2xl object-cover shrink-0"
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <div className="w-20 h-20 bg-black/30 rounded-2xl flex items-center justify-center text-white font-black text-2xl shrink-0">
      {unit.type}
    </div>
  );
}

interface DetailData {
  unit: Unit;
  detail: UnitDetail;
  dropLocation: string | null;
}

const FARMABLE_CATEGORIES = new Set([
  "Story Island", "Booster and Evolver Island", "Rookie Mission", "Fortnight",
  "Pirate King Adventure", "Raid", "Coliseum", "Arena", "Treasure Map",
  "Ambush", "Kizuna Clash", "Pirate Rumble", "Training Forest",
]);

function isFarmableLocation(loc: string | null): boolean {
  if (!loc) return false;
  const cat = loc.split(" | ")[1]?.split(" (")[0];
  return FARMABLE_CATEGORIES.has(cat ?? "");
}

interface Props {
  unitId: string | null;
  inBox: boolean;
  onClose: () => void;
  onAddToBox: (unit: Unit) => void;
  onRemoveFromBox: (unitId: string) => void;
}

export default function CharacterDetails({
  unitId,
  inBox,
  onClose,
  onAddToBox,
  onRemoveFromBox,
}: Props) {
  const [data, setData] = useState<DetailData | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!unitId) { setData(null); return; }
    setLoading(true);
    fetch(`/api/units/${unitId}`)
      .then((r) => r.json())
      .then((d) => setData(d))
      .finally(() => setLoading(false));
  }, [unitId]);

  if (!unitId) return null;

  const bg = data ? (TYPE_COLORS[data.unit.type] ?? "bg-gray-600") : "bg-gray-700";

  // Cast to unknown so renderAbility receives the real runtime value,
  // bypassing the overly-narrow `string` type in UnitDetail.
  const captainAbility = data?.detail.captain as AnyAbility;
  const specialAbility = data?.detail.special as AnyAbility;
  const specialName    = typeof data?.detail.specialName === "string"
    ? data.detail.specialName
    : null;

  // Sailor: render all present keys as labelled rows
  const sailorEntries = data?.detail.sailor
    ? Object.entries(data.detail.sailor).filter(([, v]) => !!v)
    : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg mx-4 bg-gray-900 rounded-2xl shadow-2xl overflow-y-auto max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute top-3 right-4 text-gray-400 hover:text-white text-2xl leading-none"
        >
          ×
        </button>

        {loading || !data ? (
          <div className="p-10 text-center text-gray-400">Carregando...</div>
        ) : (
          <>
            {/* Header */}
            <div className={`${bg} rounded-t-2xl p-6 flex items-center gap-5`}>
              <UnitImage unit={data.unit} bg={bg} />
              <div className="min-w-0">
                <h2 className="text-xl font-bold text-white leading-tight">
                  {data.unit.name}
                </h2>
                <p className="text-white/80 text-sm mt-1">
                  {Array.isArray(data.unit.class)
                    ? data.unit.class.join(" / ")
                    : data.unit.class}
                </p>
                <p className="text-white/60 text-xs mt-0.5">
                  ★ {data.unit.stars} · Cost {data.unit.cost}
                </p>

                {/* Farm location */}
                <div className="mt-2 flex flex-col gap-1">
                  {isFarmableLocation(data.dropLocation) ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500 text-white w-fit">
                      ✦ Farmable
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-orange-500 text-white w-fit">
                      ⭐ Rare Recruit
                    </span>
                  )}
                  {data.dropLocation ? (
                    <p className="text-white/70 text-[11px] leading-tight">
                      📍 {data.dropLocation}
                    </p>
                  ) : (
                    <p className="text-white/50 text-[11px] leading-tight">
                      📍 Rare Recruit / Tavern Only
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Stats */}
            <div className="grid grid-cols-3 gap-px bg-gray-700 border-b border-gray-700">
              {[
                { label: "HP",  value: data.unit.maxHP },
                { label: "ATK", value: data.unit.maxATK },
                { label: "RCV", value: data.unit.maxRCV },
              ].map(({ label, value }) => (
                <div key={label} className="bg-gray-800 py-3 text-center">
                  <div className="text-xs text-gray-400 uppercase tracking-wider">{label}</div>
                  <div className="text-lg font-bold text-white">{value}</div>
                </div>
              ))}
            </div>

            {/* Abilities */}
            <div className="p-5 space-y-5">
              {!!captainAbility && (
                <section>
                  <h3 className="text-xs font-semibold text-yellow-400 uppercase tracking-widest mb-2">
                    Captain Ability
                  </h3>
                  {renderAbility(captainAbility)}
                </section>
              )}

              {!!specialAbility && (
                <section>
                  <h3 className="text-xs font-semibold text-blue-400 uppercase tracking-widest mb-2">
                    Special
                    {specialName && (
                      <span className="ml-2 normal-case font-normal text-gray-400">
                        — {specialName}
                      </span>
                    )}
                  </h3>
                  {renderAbility(specialAbility)}
                </section>
              )}

              {sailorEntries.length > 0 && (
                <section>
                  <h3 className="text-xs font-semibold text-green-400 uppercase tracking-widest mb-2">
                    Crewmate Abilities
                  </h3>
                  <div className="space-y-2">
                    {sailorEntries.map(([key, val]) => (
                      <div key={key}>
                        <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-widest mb-0.5">
                          {key}
                        </p>
                        {renderAbility(val as AnyAbility)}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {!captainAbility && !specialAbility && sailorEntries.length === 0 && (
                <p className="text-gray-500 text-sm">Sem habilidades registradas.</p>
              )}

              {/* Box action */}
              <div className="pt-2">
                {inBox ? (
                  <button
                    onClick={() => { onRemoveFromBox(data.unit.id); onClose(); }}
                    className="w-full py-2.5 rounded-xl bg-red-700 hover:bg-red-600 text-white font-semibold transition-colors"
                  >
                    Remover da Box
                  </button>
                ) : (
                  <button
                    onClick={() => { onAddToBox(data.unit); onClose(); }}
                    className="w-full py-2.5 rounded-xl bg-yellow-500 hover:bg-yellow-400 text-gray-900 font-semibold transition-colors"
                  >
                    Adicionar à Box
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
