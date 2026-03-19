"use client";

import { useState, useEffect } from "react";
import type { Unit } from "@/lib/optcData";
import CharacterDetails from "@/components/CharacterDetails";

const TYPE_COLORS: Record<string, string> = {
  STR: "bg-red-600",
  DEX: "bg-green-600",
  QCK: "bg-blue-600",
  PSY: "bg-yellow-500",
  INT: "bg-purple-600",
};

const MECHANIC_GROUPS = [
  {
    label: "Crew Debuffs",
    mechanics: ["Bind", "Despair", "Paralysis", "Special Bind", "ATK Down", "RCV Down", "Blindness", "Burn", "Slot Bind"],
  },
  {
    label: "Enemy Buffs",
    mechanics: ["Damage Reduction", "Threshold Reduction", "Barrier", "DEF Up", "Resilience", "Enrage"],
  },
] as const;

const ALL_MECHANICS = MECHANIC_GROUPS.flatMap((g) => g.mechanics);

// One colour per requirement slot (cycles if > 5 requirements)
const REQ_COLORS = [
  "bg-violet-500", "bg-blue-500", "bg-orange-400", "bg-pink-500", "bg-teal-400",
];

interface Requirement {
  mechanic: string;
  turns: string; // string so the input can be empty without coercing to 0
}

interface MatchResult {
  id: string;
  matchedRequirements: number[];
  sources: string[];
  isConditional: boolean;
  tier: "S" | "A" | "B";
}

const SLOT_LABELS = ["Capitão", "Amigo", "Sub 1", "Sub 2", "Sub 3", "Sub 4"] as const;

interface FarmSuggestion {
  unit: Unit;
  matchedRequirements: number[];
  sources: string[];
  isConditional: boolean;
  tier: "S" | "A" | "B";
  justifications: string[];
  dropLocation: string;
  synergyScore: number;
}

const TIER_BADGE: Record<string, { className: string }> = {
  S: { className: "bg-gradient-to-r from-yellow-400 to-orange-500 text-gray-900 font-black" },
  A: { className: "bg-blue-500 text-white font-bold" },
  B: { className: "bg-stone-600 text-gray-300 font-semibold" },
};

const SOURCE_BADGES: Record<string, { label: string; className: string }> = {
  special: { label: "SPEC", className: "bg-orange-500 text-white" },
  captain: { label: "CAPT", className: "bg-green-600 text-white" },
  sailor:  { label: "SAIL", className: "bg-teal-600 text-white" },
};

function thumbnailUrl(id: string): string {
  const paddedId = String(parseInt(id, 10)).padStart(4, "0");
  return `/thumbnails/${paddedId}.png`;
}

function UnitAvatar({ unit, size = "md" }: { unit: Unit; size?: "sm" | "md" }) {
  const [failed, setFailed] = useState(false);
  const bg = TYPE_COLORS[unit.type] ?? "bg-gray-600";
  const sizeClass = size === "sm" ? "w-12 h-12 text-xs" : "w-14 h-14 text-sm";

  if (!failed) {
    return (
      <img
        src={thumbnailUrl(unit.id)}
        alt={unit.name}
        title={unit.name}
        className={`${sizeClass} rounded-xl object-cover shrink-0`}
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <div
      className={`${sizeClass} ${bg} rounded-xl flex items-center justify-center font-black text-white select-none shrink-0`}
      title={unit.name}
    >
      {unit.type}
    </div>
  );
}

function EmptySlot({ label }: { label: string }) {
  return (
    <div className="w-12 h-12 rounded-xl bg-gray-700 border-2 border-dashed border-gray-600 flex items-center justify-center text-gray-500 text-sm font-bold select-none">
      {label}
    </div>
  );
}

export default function Home() {
  const [units, setUnits] = useState<Unit[]>([]);
  const [box, setBox] = useState<Unit[]>([]);
  const [boxLoaded, setBoxLoaded] = useState(false);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);

  // Modal
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Requirements list
  const [requirements, setRequirements] = useState<Requirement[]>([
    { mechanic: ALL_MECHANICS[0], turns: "" },
  ]);
  const [filtering, setFiltering] = useState(false);
  const [matchResults, setMatchResults] = useState<MatchResult[] | null>(null);

  // Farm suggestions
  const [farmSuggestions, setFarmSuggestions] = useState<FarmSuggestion[] | null>(null);

  // Team: 6 slots [captain, friend, sub×4]
  const [team, setTeam] = useState<(string | null)[]>(Array(6).fill(null));
  const [captainMultiplier, setCaptainMultiplier] = useState(0);
  const [suggesting, setSuggesting] = useState(false);
  const [pickingSlot, setPickingSlot] = useState<number | null>(null);

  // ── LocalStorage: load on first mount ──
  useEffect(() => {
    try {
      const storedBox = localStorage.getItem("optc-box");
      if (storedBox) setBox(JSON.parse(storedBox) as Unit[]);
    } catch { /* corrupted — start fresh */ }
    try {
      const storedTeam = localStorage.getItem("optc-team");
      if (storedTeam) setTeam(JSON.parse(storedTeam) as (string | null)[]);
      const storedMult = localStorage.getItem("optc-captain-mult");
      if (storedMult) setCaptainMultiplier(JSON.parse(storedMult) as number);
    } catch { /* corrupted — start fresh */ }
    try {
      const storedReqs = localStorage.getItem("optc-requirements");
      if (storedReqs) setRequirements(JSON.parse(storedReqs) as Requirement[]);
    } catch { /* corrupted — start fresh */ }
    setBoxLoaded(true);
  }, []);

  // ── LocalStorage: persist box on change ──
  useEffect(() => {
    if (!boxLoaded) return;
    localStorage.setItem("optc-box", JSON.stringify(box));
  }, [box, boxLoaded]);

  // ── LocalStorage: persist team on change ──
  useEffect(() => {
    if (!boxLoaded) return;
    localStorage.setItem("optc-team", JSON.stringify(team));
    localStorage.setItem("optc-captain-mult", JSON.stringify(captainMultiplier));
  }, [team, captainMultiplier, boxLoaded]);

  // ── LocalStorage: persist requirements on change ──
  useEffect(() => {
    if (!boxLoaded) return;
    localStorage.setItem("optc-requirements", JSON.stringify(requirements));
  }, [requirements, boxLoaded]);

  // Debounced search
  useEffect(() => {
    const q = query.trim();
    if (!q) { setUnits([]); return; }

    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
        if (res.ok) setUnits(await res.json());
      } finally {
        setSearching(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [query]);

  function addToBox(unit: Unit) {
    setBox((prev) => (prev.some((u) => u.id === unit.id) ? prev : [...prev, unit]));
  }

  function removeFromBox(unitId: string) {
    setBox((prev) => prev.filter((u) => u.id !== unitId));
    setMatchResults((prev) => prev?.filter((r) => r.id !== unitId) ?? null);
    // Remove from team if present
    setTeam((prev) => prev.map((id) => (id === unitId ? null : id)));
  }

  function clearBox() {
    setBox([]);
    setMatchResults(null);
    setFarmSuggestions(null);
    setTeam(Array(6).fill(null));
    setCaptainMultiplier(0);
  }

  function setSlot(slotIdx: number, unitId: string | null) {
    setTeam((prev) => {
      const next = [...prev];
      next[slotIdx] = unitId;
      return next;
    });
    if (slotIdx === 0 && unitId === null) setCaptainMultiplier(0);
  }

  function clearTeam() {
    setTeam(Array(6).fill(null));
    setCaptainMultiplier(0);
  }

  function addRequirement() {
    setRequirements((prev) => [...prev, { mechanic: ALL_MECHANICS[0], turns: "" }]);
    setMatchResults(null);
  }

  function removeRequirement(index: number) {
    setRequirements((prev) => prev.filter((_, i) => i !== index));
    setMatchResults(null);
  }

  function updateRequirement(index: number, field: keyof Requirement, value: string) {
    setRequirements((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: value };
      return next;
    });
    setMatchResults(null);
  }

  async function runSuggest() {
    if (box.length === 0) return;
    setSuggesting(true);
    try {
      const counterIds = (matchResults ?? [])
        .slice()
        .sort((a, b) => b.matchedRequirements.length - a.matchedRequirements.length)
        .map((r) => r.id);

      const res = await fetch("/api/suggest-team", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          boxIds: box.map((u) => u.id),
          counterIds,
          currentTeam: team,
        }),
      });
      const data = await res.json() as { team: (string | null)[]; captainMultiplier: number };
      setTeam(data.team);
      setCaptainMultiplier(data.captainMultiplier);
    } finally {
      setSuggesting(false);
    }
  }

  async function runFilter() {
    if (box.length === 0) return;
    setFiltering(true);
    setMatchResults(null);
    setFarmSuggestions(null);
    try {
      const boxIds = box.map((u) => u.id);
      const reqs = requirements.map((r) => ({
        mechanic: r.mechanic,
        turns: Number(r.turns) || 0,
      }));

      const captainId = team[0] ?? undefined;

      const [filterRes, farmRes] = await Promise.all([
        fetch("/api/filter", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ boxIds, requirements: reqs }),
        }),
        fetch("/api/farm-suggestions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ boxIds, requirements: reqs, captainId }),
        }),
      ]);

      const filterData = await filterRes.json();
      const farmData = await farmRes.json();
      setMatchResults(filterData.results ?? []);
      setFarmSuggestions(farmData.suggestions ?? []);
    } finally {
      setFiltering(false);
    }
  }

  const boxMap = new Map(box.map((u) => [u.id, u]));

  const matchMap = new Map<string, { reqs: number[]; sources: string[]; isConditional: boolean; tier: "S" | "A" | "B" }>(
    (matchResults ?? []).map((r) => [r.id, {
      reqs: r.matchedRequirements,
      sources: r.sources,
      isConditional: r.isConditional,
      tier: r.tier,
    }])
  );

  return (
    <>
      <main className="flex flex-col items-center gap-8 p-8 pb-16">
        <h1 className="text-4xl font-bold text-yellow-400 tracking-wide">
          OPTC Team Builder
        </h1>

        {/* ── Minha Box ── */}
        <section className="w-full max-w-xl bg-gray-800 rounded-2xl p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-lg font-semibold text-yellow-300">Minha Box</h2>
            {box.length > 0 && (
              <button
                onClick={clearBox}
                className="text-xs px-3 py-1.5 bg-gray-700 hover:bg-red-800 text-gray-400 hover:text-white rounded-lg transition-colors"
              >
                Limpar Box
              </button>
            )}
          </div>
          {box.length === 0 ? (
            <p className="text-gray-500 text-sm">Nenhum personagem adicionado</p>
          ) : (
            <div className="flex flex-wrap gap-3">
              {box.map((unit) => {
                const match = matchMap.get(unit.id);
                const isCounter = !!match && match.reqs.length > 0;
                const isConditional = isCounter && match!.isConditional;
                const sources = isCounter ? match!.sources : [];
                return (
                  <div key={unit.id} className="relative group flex flex-col items-center gap-1">
                    {/* Ring highlight — green if guaranteed, yellow if conditional */}
                    <div
                      className={`rounded-xl transition-all ${
                        isConditional
                          ? "ring-4 ring-yellow-400 ring-offset-2 ring-offset-gray-800"
                          : isCounter
                          ? "ring-4 ring-green-400 ring-offset-2 ring-offset-gray-800"
                          : ""
                      }`}
                    >
                      <button
                        onClick={() => setSelectedId(unit.id)}
                        className="block"
                        title={unit.name}
                      >
                        <UnitAvatar unit={unit} size="sm" />
                      </button>
                    </div>

                    {/* Tier + dots + source badges */}
                    {isCounter && (
                      <div className="flex flex-col items-center gap-0.5">
                        {/* Tier badge */}
                        <span
                          className={`text-[9px] px-1.5 py-px rounded-full ${TIER_BADGE[match!.tier]?.className ?? ""}`}
                          title={`Tier ${match!.tier}`}
                        >
                          {match!.tier}
                        </span>
                        {/* Requirement dots */}
                        <div className="flex gap-0.5 items-center">
                          {match!.reqs.map((idx) => (
                            <span
                              key={idx}
                              className={`w-2 h-2 rounded-full ${REQ_COLORS[idx % REQ_COLORS.length]}`}
                              title={`Req. ${idx + 1}: ${requirements[idx]?.mechanic}`}
                            />
                          ))}
                          {isConditional && (
                            <span title="Counter condicional" className="text-[9px] leading-none">⚠️</span>
                          )}
                        </div>
                        {/* Source badges */}
                        <div className="flex gap-0.5">
                          {sources.map((src) => {
                            const badge = SOURCE_BADGES[src];
                            return badge ? (
                              <span
                                key={src}
                                className={`text-[8px] font-bold px-0.5 rounded ${badge.className}`}
                                title={src}
                              >
                                {badge.label}
                              </span>
                            ) : null;
                          })}
                        </div>
                      </div>
                    )}

                    {/* Remove button */}
                    <button
                      onClick={() => removeFromBox(unit.id)}
                      className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-red-600 text-white text-[10px] leading-none flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                      title="Remover"
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {matchResults !== null && (
            <div className="mt-3 space-y-1">
              {matchResults.length === 0 ? (
                <p className="text-sm text-gray-400">Nenhum personagem da box countera os requisitos.</p>
              ) : (
                <>
                  <p className="text-sm text-green-400">
                    {matchResults.length} counter(s) encontrado(s).
                  </p>
                  {matchResults.some((r) => r.isConditional) && (
                    <p className="text-sm text-yellow-400">
                      ⚠️ Borda amarela = counter condicional (requer condição específica no Special).
                    </p>
                  )}
                </>
              )}
            </div>
          )}
        </section>

        {/* ── Requisitos da Fase ── */}
        <section className="w-full max-w-xl bg-gray-800 rounded-2xl p-4">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-yellow-300">Requisitos da Fase</h2>
            <button
              onClick={addRequirement}
              className="text-xs px-3 py-1.5 bg-gray-700 hover:bg-gray-600 text-gray-300 rounded-lg transition-colors"
            >
              + Adicionar Requisito
            </button>
          </div>

          <div className="space-y-3">
            {requirements.map((req, idx) => (
              <div key={idx} className="flex flex-wrap gap-2 items-end">
                {/* Numbered colour badge matching the dot in the box */}
                <div
                  className={`w-5 h-5 rounded-full ${REQ_COLORS[idx % REQ_COLORS.length]} flex items-center justify-center text-[10px] font-bold text-white shrink-0 self-end mb-2.5`}
                >
                  {idx + 1}
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs text-gray-400 uppercase tracking-wider">
                    Mecânica
                  </label>
                  <select
                    value={req.mechanic}
                    onChange={(e) => updateRequirement(idx, "mechanic", e.target.value)}
                    className="bg-gray-700 text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-yellow-500"
                  >
                    {MECHANIC_GROUPS.map((group) => (
                      <optgroup key={group.label} label={group.label}>
                        {group.mechanics.map((m) => (
                          <option key={m} value={m}>{m}</option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs text-gray-400 uppercase tracking-wider">
                    Turnos mín.
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={req.turns}
                    onChange={(e) => updateRequirement(idx, "turns", e.target.value)}
                    placeholder="0"
                    className="w-20 bg-gray-700 text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-yellow-500"
                  />
                </div>

                {requirements.length > 1 && (
                  <button
                    onClick={() => removeRequirement(idx)}
                    className="self-end mb-1 px-2 py-2 text-gray-500 hover:text-red-400 transition-colors text-xl leading-none"
                    title="Remover requisito"
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              onClick={runFilter}
              disabled={filtering || box.length === 0}
              className="px-5 py-2 bg-yellow-500 hover:bg-yellow-400 disabled:opacity-40 text-gray-900 font-semibold rounded-lg transition-colors text-sm"
            >
              {filtering ? "Buscando..." : "Buscar Counters"}
            </button>
            <button
              onClick={runSuggest}
              disabled={suggesting || box.length === 0}
              className="px-5 py-2 bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white font-semibold rounded-lg transition-colors text-sm"
            >
              {suggesting ? "Completando..." : "Completar Time com IA"}
            </button>
            {box.length === 0 && (
              <p className="text-xs text-gray-500">Adicione personagens à Box primeiro.</p>
            )}
          </div>
        </section>

        {/* ── Meu Time ── */}
        <section className="w-full max-w-xl bg-gray-800 rounded-2xl p-4">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-violet-300">Meu Time</h2>
            {team.some((id) => id !== null) && (
              <button
                onClick={clearTeam}
                className="text-xs px-3 py-1.5 bg-gray-700 hover:bg-red-800 text-gray-400 hover:text-white rounded-lg transition-colors"
              >
                Limpar Time
              </button>
            )}
          </div>

          <div className="grid grid-cols-6 gap-2">
            {SLOT_LABELS.map((label, slotIdx) => {
              const unitId = team[slotIdx];
              const unit = unitId ? boxMap.get(unitId) : undefined;
              const match = unitId ? matchMap.get(unitId) : undefined;
              const isCounter = !!match && match.reqs.length > 0;
              const isConditional = isCounter && match!.isConditional;
              const isCaptain = slotIdx === 0;
              const labelColor = isCaptain ? "text-yellow-400" : slotIdx === 1 ? "text-blue-300" : "text-gray-400";

              return (
                <div key={slotIdx} className="flex flex-col items-center gap-1">
                  <span className={`text-[8px] font-bold uppercase tracking-widest ${labelColor} text-center leading-tight`}>
                    {label}
                  </span>

                  {unit ? (
                    <div className="relative flex flex-col items-center gap-0.5">
                      {/* Unit avatar with ring */}
                      <div
                        className={`rounded-xl ${
                          isCaptain
                            ? "ring-2 ring-yellow-400 ring-offset-1 ring-offset-gray-800"
                            : isConditional
                            ? "ring-2 ring-yellow-400 ring-offset-1 ring-offset-gray-800"
                            : isCounter
                            ? "ring-2 ring-green-400 ring-offset-1 ring-offset-gray-800"
                            : ""
                        }`}
                      >
                        <button onClick={() => setSelectedId(unitId)} title={unit.name}>
                          <UnitAvatar unit={unit} size="sm" />
                        </button>
                      </div>

                      {/* Captain multiplier badge */}
                      {isCaptain && captainMultiplier > 1 && (
                        <span className="text-[9px] font-bold bg-yellow-500 text-gray-900 px-1 rounded-sm leading-tight">
                          {captainMultiplier}x ATK
                        </span>
                      )}

                      {/* Tier + debuff coverage */}
                      {isCounter && match && (
                        <div className="w-full flex flex-col items-center gap-px">
                          <span
                            className={`text-[9px] px-1.5 py-px rounded-full ${TIER_BADGE[match.tier]?.className ?? ""}`}
                          >
                            {match.tier}
                          </span>
                          {match.reqs.map((idx) => (
                            <span
                              key={idx}
                              className="text-[8px] text-green-400 leading-tight text-center"
                              title={requirements[idx]?.mechanic}
                            >
                              ✅ {requirements[idx]?.mechanic.split(" ").slice(0, 2).join(" ")}
                            </span>
                          ))}
                          {isConditional && (
                            <span className="text-[8px] text-yellow-400 leading-tight">⚠️ cond.</span>
                          )}
                        </div>
                      )}

                      {/* Source badges */}
                      {isCounter && match && (
                        <div className="flex gap-0.5 flex-wrap justify-center">
                          {match.sources.map((src) => {
                            const badge = SOURCE_BADGES[src];
                            return badge ? (
                              <span
                                key={src}
                                className={`text-[7px] font-bold px-0.5 rounded ${badge.className}`}
                              >
                                {badge.label}
                              </span>
                            ) : null;
                          })}
                        </div>
                      )}

                      {/* Remove from slot */}
                      <button
                        onClick={() => setSlot(slotIdx, null)}
                        className="text-[9px] text-gray-600 hover:text-red-400 transition-colors leading-none"
                        title="Remover do time"
                      >
                        ✕ remover
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setPickingSlot(slotIdx)}
                      disabled={box.length === 0}
                      className="w-12 h-12 rounded-xl bg-gray-700 border-2 border-dashed border-gray-600 hover:border-violet-500 hover:bg-gray-600 disabled:opacity-40 flex items-center justify-center text-gray-400 hover:text-violet-400 text-xl transition-colors"
                      title="Adicionar ao time"
                    >
                      +
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <p className="text-xs text-gray-600 mt-3">
            Clique em + para escolher manualmente • "Completar com IA" preenche os slots vazios
          </p>
        </section>

        {/* ── Sugestões de Farm ── */}
        {farmSuggestions !== null && (
          <section className="w-full max-w-xl bg-gray-800 rounded-2xl p-4">
            <h2 className="text-lg font-semibold text-emerald-300 mb-1">
              💡 Guia de Farm: Counters que você não tem
            </h2>
            <p className="text-xs text-gray-500 mb-4">
              Personagens farmáveis · Ordenados por Tier (S→A→B) e ID mais recente
            </p>

            {farmSuggestions.length === 0 ? (
              <p className="text-sm text-gray-400">
                Nenhum personagem farmável encontrado para esses requisitos.
              </p>
            ) : (
              <div className="space-y-3">
                {farmSuggestions.map((s) => {
                  const alreadyInBox = box.some((u) => u.id === s.unit.id);
                  return (
                    <div
                      key={s.unit.id}
                      className="flex gap-3 bg-gray-750 bg-gray-700/50 rounded-xl p-3 items-start"
                    >
                      {/* Avatar */}
                      <button
                        onClick={() => setSelectedId(s.unit.id)}
                        className="shrink-0"
                        title={s.unit.name}
                      >
                        <UnitAvatar unit={s.unit} size="sm" />
                      </button>

                      {/* Info */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2 flex-wrap">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {/* Tier badge — prominent */}
                              <span
                                className={`text-[10px] px-2 py-0.5 rounded-full shrink-0 ${TIER_BADGE[s.tier]?.className ?? ""}`}
                              >
                                Tier {s.tier}
                              </span>
                              {s.synergyScore >= 10 && (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-green-600 text-white shrink-0">
                                  🔥 Ótima Sinergia
                                </span>
                              )}
                              <p className="text-sm font-semibold text-white leading-tight truncate">
                                {s.unit.name}
                              </p>
                            </div>
                            <p className="text-xs text-gray-400 mt-0.5">
                              #{s.unit.id} · ★{s.unit.stars} · Cost {s.unit.cost}
                            </p>
                          </div>
                          {/* Farmable / location badge */}
                          <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full shrink-0 whitespace-nowrap ${
                            s.dropLocation === "Rare Recruit / Tavern Only"
                              ? "bg-orange-600 text-white"
                              : "bg-blue-600 text-white"
                          }`}>
                            {s.dropLocation === "Rare Recruit / Tavern Only" ? "⭐ Rare Recruit" : "✦ Farmable"}
                          </span>
                        </div>

                        {/* Justifications */}
                        <ul className="mt-1.5 space-y-0.5">
                          {s.justifications.map((j, i) => (
                            <li key={i} className="text-xs text-gray-300 leading-snug">
                              • {j}
                            </li>
                          ))}
                          {s.isConditional && (
                            <li className="text-xs text-yellow-400">⚠️ Counter condicional</li>
                          )}
                        </ul>

                        {/* Official drop location */}
                        <p className={`mt-1.5 text-[11px] font-medium leading-tight ${
                          s.dropLocation === "Rare Recruit / Tavern Only"
                            ? "text-orange-400"
                            : "text-blue-300"
                        }`}>
                          📍 Farmable em: {s.dropLocation}
                        </p>

                        {/* Source badges */}
                        <div className="flex gap-1 mt-1.5 flex-wrap">
                          {s.sources.map((src) => {
                            const badge = SOURCE_BADGES[src];
                            return badge ? (
                              <span
                                key={src}
                                className={`text-[8px] font-bold px-1 py-0.5 rounded ${badge.className}`}
                              >
                                {badge.label}
                              </span>
                            ) : null;
                          })}
                        </div>
                      </div>

                      {/* Add to box button */}
                      <div className="shrink-0">
                        {alreadyInBox ? (
                          <span className="text-[10px] text-green-400 font-semibold">✓ Na Box</span>
                        ) : (
                          <button
                            onClick={() => addToBox(s.unit)}
                            className="text-[10px] font-semibold px-2 py-1.5 bg-yellow-500 hover:bg-yellow-400 text-gray-900 rounded-lg transition-colors whitespace-nowrap"
                          >
                            + Adicionei
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* ── Search bar ── */}
        <div className="w-full max-w-xl">
          <div className="relative">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por ID ou nome..."
              className="w-full bg-gray-800 text-white rounded-xl px-4 py-3 pl-10 focus:outline-none focus:ring-2 focus:ring-yellow-500 placeholder-gray-500"
            />
            <svg
              className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500"
              fill="none" viewBox="0 0 24 24" stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            {searching && (
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-gray-500">
                Buscando...
              </span>
            )}
          </div>
        </div>

        {/* ── Unit list ── */}
        {units.length > 0 && (
          <ul className="w-full max-w-xl space-y-2">
            {units.map((unit) => (
              <li
                key={unit.id}
                onClick={() => setSelectedId(unit.id)}
                className="flex items-center gap-3 bg-gray-800 hover:bg-gray-700 rounded-lg px-4 py-3 cursor-pointer transition-colors"
              >
                <UnitAvatar unit={unit} />
                <div className="flex flex-col min-w-0">
                  <span className="font-medium truncate">{unit.name}</span>
                  <span className="text-xs text-gray-400">
                    {Array.isArray(unit.class) ? unit.class.join(" / ") : unit.class}
                  </span>
                </div>
                <span className="ml-auto text-xs px-2 py-0.5 rounded bg-gray-700 text-gray-300 shrink-0">
                  {unit.type}
                </span>
              </li>
            ))}
          </ul>
        )}

        {query.trim() && !searching && units.length === 0 && (
          <p className="text-gray-500 text-sm">Nenhum personagem encontrado.</p>
        )}
      </main>

      {/* ── Picker overlay ── */}
      {pickingSlot !== null && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 backdrop-blur-sm px-4"
          onClick={() => setPickingSlot(null)}
        >
          <div
            className="bg-gray-900 rounded-2xl p-4 w-full max-w-sm max-h-[70vh] flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-white">
                Escolher para{" "}
                <span className="text-violet-300">{SLOT_LABELS[pickingSlot]}</span>
              </h3>
              <button
                onClick={() => setPickingSlot(null)}
                className="text-gray-400 hover:text-white text-xl leading-none"
              >
                ×
              </button>
            </div>

            <div className="overflow-y-auto flex-1 space-y-1 pr-1">
              {box
                .filter((u) => !team.includes(u.id))
                .map((unit) => {
                  const match = matchMap.get(unit.id);
                  const isCounter = !!match && match.reqs.length > 0;
                  const captainUnit = team[0] ? boxMap.get(team[0]) : undefined;
                  const captainClasses: string[] = captainUnit
                    ? Array.isArray(captainUnit.class) ? captainUnit.class : [captainUnit.class]
                    : [];
                  const unitClasses: string[] = Array.isArray(unit.class) ? unit.class : [unit.class];
                  const hasPickerSynergy = !!captainUnit && (
                    unit.type === captainUnit.type ||
                    unitClasses.some((c) => captainClasses.includes(c))
                  );

                  return (
                    <button
                      key={unit.id}
                      onClick={() => {
                        setSlot(pickingSlot!, unit.id);
                        setPickingSlot(null);
                      }}
                      className="w-full flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-gray-700 transition-colors text-left"
                    >
                      <UnitAvatar unit={unit} size="sm" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="text-sm font-medium text-white truncate">{unit.name}</p>
                          {hasPickerSynergy && (
                            <span className="text-[8px] font-bold px-1 py-px rounded-full bg-green-700 text-white shrink-0">
                              🔥
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-gray-400">
                          {unit.type} · ★{unit.stars}
                        </p>
                      </div>
                      {isCounter && (
                        <div className="flex flex-col items-end gap-0.5 shrink-0">
                          {match!.reqs.map((idx) => (
                            <span
                              key={idx}
                              className="text-[8px] text-green-400 leading-tight"
                            >
                              ✅ {requirements[idx]?.mechanic.split(" ").slice(0, 2).join(" ")}
                            </span>
                          ))}
                        </div>
                      )}
                    </button>
                  );
                })}
              {box.filter((u) => !team.includes(u.id)).length === 0 && (
                <p className="text-gray-500 text-sm text-center py-6">
                  Todos os personagens da Box já estão no time.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Modal ── */}
      <CharacterDetails
        unitId={selectedId}
        inBox={box.some((u) => u.id === selectedId)}
        onClose={() => setSelectedId(null)}
        onAddToBox={addToBox}
        onRemoveFromBox={removeFromBox}
      />
    </>
  );
}
