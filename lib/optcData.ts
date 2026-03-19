import fs from "fs";
import path from "path";

export interface Unit {
  id: string;
  name: string;
  type: string;
  class: string | string[];
  stars: string;
  cost: number;
  combo: number;
  sockets: number;
  maxLevel: number;
  maxEXP: number;
  minHP: number;
  minATK: number;
  minRCV: number;
  maxHP: number;
  maxATK: number;
  maxRCV: number;
  growth: number | null;
}

export interface UnitDetail {
  captain?: string;
  special?: string;
  specialName?: string;
  sailor?: Record<string, string>;
  sailorNotes?: string;
  limit?: string[];
  potential?: Array<{ Name: string; description: string[] }>;
  potentialNotes?: string;
  support?: Array<{ Characters: string; description: string[] }>;
}

export type UnitsMap = Record<string, Unit>;
export type DetailsMap = Record<string, UnitDetail>;

export type DropsMap = Record<string, string>;

// Module-level cache so the files are read only once per server lifetime
let unitsCache:   UnitsMap   | null = null;
let detailsCache: DetailsMap | null = null;
let dropsCache:   DropsMap   | null = null;

function readJson<T>(filename: string): T {
  const filePath = path.join(process.cwd(), "data", filename);
  const raw = fs.readFileSync(filePath, "utf-8");
  return JSON.parse(raw) as T;
}

export function getUnits(): UnitsMap {
  if (!unitsCache) {
    unitsCache = readJson<UnitsMap>("units.json");
  }
  return unitsCache;
}

export function getDetails(): DetailsMap {
  if (!detailsCache) {
    detailsCache = readJson<DetailsMap>("details.json");
  }
  return detailsCache;
}

export function getDrops(): DropsMap {
  if (!dropsCache) {
    dropsCache = readJson<DropsMap>("drops.json");
  }
  return dropsCache;
}

export function getUnitsList(): Unit[] {
  return Object.values(getUnits());
}
