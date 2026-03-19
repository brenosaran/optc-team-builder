/**
 * debug_optc.js — Operação Investigação Kumadori (ID 0734)
 *
 * Baixa o arquivo drops.js do optc-db.github.io, extrai o mapeamento de
 * unidade → local de drop e gera data/drops.json no formato:
 *   { "734": "Tower of Law - Gates of Justice | Story Island", ... }
 *
 * Uso:  node debug_optc.js
 */

"use strict";
const https = require("https");
const fs    = require("fs");
const path  = require("path");

// ─────────────────────────────────────────────────────────────────────────────
// HTTP helper
// ─────────────────────────────────────────────────────────────────────────────
function fetchText(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { "User-Agent": "Mozilla/5.0 (optc-tool)" } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        // Follow one redirect
        return fetchText(res.headers.location).then(resolve).catch(reject);
      }
      let body = "";
      res.on("data", (chunk) => (body += chunk));
      res.on("end",  () => resolve({ status: res.statusCode, body }));
    }).on("error", reject);
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Parse drops.js → plain object
// ─────────────────────────────────────────────────────────────────────────────
function parseDropsJs(src) {
  // drops.js sets  window.drops = { ... }
  // We stub window and eval in a sandboxed Function to capture the value.
  const window = {};
  try {
    // eslint-disable-next-line no-new-func
    new Function("window", src)(window);
  } catch (e) {
    throw new Error("Failed to eval drops.js: " + e.message);
  }
  if (!window.drops) throw new Error("window.drops not set after eval");
  return window.drops;
}

// ─────────────────────────────────────────────────────────────────────────────
// Build unit → location map
// ─────────────────────────────────────────────────────────────────────────────
/**
 * Stage objects look like:
 *   { name: 'Tower of Law', '1': [ids], '2': [ids], 'Completion Units': [ids], ... }
 *
 * We collect every numeric key + 'Completion Units' as drop slots.
 * Priority: unconditional drops (numeric keys) > completion units.
 *
 * Output: { "unitId": "stageName | categoryName" }
 * Only first occurrence per unit is stored (earlier categories = more common).
 */
function buildDropMap(drops) {
  // Map: unitId (string) → first location string
  const map = {};

  // Category priority order (story/regular content first, then event modes)
  const PRIORITY_ORDER = [
    "Story Island",
    "Booster and Evolver Island",
    "Rookie Mission",
    "Fortnight",
    "Pirate King Adventure",
    "Raid",
    "Coliseum",
    "Arena",
    "Treasure Map",
    "Ambush",
    "Kizuna Clash",
    "Pirate Rumble",
    "Special",
    "Training Forest",
  ];

  // Process categories in priority order, then any extras
  const categories = [
    ...PRIORITY_ORDER.filter((c) => drops[c]),
    ...Object.keys(drops).filter((c) => !PRIORITY_ORDER.includes(c)),
  ];

  for (const category of categories) {
    const stages = drops[category];
    if (!Array.isArray(stages)) continue;

    for (const stage of stages) {
      const stageName = stage.name || stage.dropID || "(unknown)";
      const location  = `${stageName} | ${category}`;

      // Collect unit IDs from all numeric difficulty keys + Completion Units
      const unitIds = new Set();

      for (const key of Object.keys(stage)) {
        // Numeric difficulty keys (1, 2, 3 …)
        if (/^\d+$/.test(key) && Array.isArray(stage[key])) {
          stage[key].forEach((id) => unitIds.add(String(id)));
        }
        // Completion Units
        if (key === "Completion Units" && Array.isArray(stage[key])) {
          stage[key].forEach((id) => unitIds.add(String(id)));
        }
      }

      // Register location for each unit (first occurrence wins)
      for (const id of unitIds) {
        if (!map[id]) map[id] = location;
      }
    }
  }

  return map;
}

// ─────────────────────────────────────────────────────────────────────────────
// Main
// ─────────────────────────────────────────────────────────────────────────────
(async () => {
  const DROPS_URL = "https://optc-db.github.io/common/data/drops.js";
  const OUT_PATH  = path.join(__dirname, "data", "drops.json");

  // ── 1. Download ──────────────────────────────────────────────────────────
  console.log("Downloading drops.js …");
  const { status, body } = await fetchText(DROPS_URL);
  console.log(`  HTTP ${status}  |  ${(body.length / 1024).toFixed(1)} KB`);

  // ── 2. Parse ─────────────────────────────────────────────────────────────
  console.log("Parsing window.drops …");
  const drops = parseDropsJs(body);
  const categories = Object.keys(drops);
  console.log(`  Categories found (${categories.length}):`, categories.join(", "));

  // ── 3. Verify target unit 734 (Kumadori) ─────────────────────────────────
  console.log("\n── Investigação: unit 734 ──────────────────────────────────────");
  let found734 = false;
  for (const category of categories) {
    const stages = drops[category];
    if (!Array.isArray(stages)) continue;
    for (const stage of stages) {
      for (const key of Object.keys(stage)) {
        if (Array.isArray(stage[key]) && stage[key].includes(734)) {
          console.log(`  ✓ Found in [${category}] → stage "${stage.name}" → difficulty "${key}"`);
          found734 = true;
        }
      }
    }
  }
  if (!found734) console.log("  ✗ Unit 734 not found in any drop table.");

  // ── 4. Check farmable keywords ────────────────────────────────────────────
  console.log("\n── Farmable category verification ──────────────────────────────");
  const FARMABLE_CATS = ["Coliseum", "Arena", "Treasure Map", "Ambush", "Kizuna Clash", "Pirate Rumble", "Raid", "Fortnight"];
  for (const cat of FARMABLE_CATS) {
    if (drops[cat]) {
      const count = drops[cat].reduce((n, s) => {
        const ids = new Set();
        Object.keys(s).forEach(k => { if (Array.isArray(s[k])) s[k].forEach(id => ids.add(id)); });
        return n + ids.size;
      }, 0);
      console.log(`  [${cat}]: ${drops[cat].length} stages, ~${count} unit slots`);
    } else {
      // Fuzzy match (Coliseum vs Colosseum)
      const fuzzy = categories.find(c => c.toLowerCase().includes(cat.toLowerCase()));
      if (fuzzy) console.log(`  [${cat}]: not found directly; fuzzy match → "${fuzzy}"`);
      else console.log(`  [${cat}]: not present`);
    }
  }

  // ── 5. Build map ──────────────────────────────────────────────────────────
  console.log("\nBuilding unit → location map …");
  const dropMap = buildDropMap(drops);
  const totalUnits = Object.keys(dropMap).length;
  console.log(`  Mapped ${totalUnits} unique unit IDs`);

  // Spot-check a few well-known units
  const SPOT_CHECK = { "734": "Kumadori", "28": "Luffy", "739": "Robin (Enies Lobby)" };
  console.log("\n── Spot checks ─────────────────────────────────────────────────");
  for (const [id, name] of Object.entries(SPOT_CHECK)) {
    console.log(`  ${id} (${name}): ${dropMap[id] ?? "(not in drops)"}`);
  }

  // ── 6. Write drops.json ───────────────────────────────────────────────────
  fs.writeFileSync(OUT_PATH, JSON.stringify(dropMap, null, 2), "utf-8");
  console.log(`\n✅  Written ${OUT_PATH}  (${(fs.statSync(OUT_PATH).size / 1024).toFixed(1)} KB)`);
})().catch((err) => {
  console.error("Fatal:", err.message);
  process.exit(1);
});
