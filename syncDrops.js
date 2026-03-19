/**
 * syncDrops.js — Sincroniza data/drops.json com optc-db.github.io
 *
 * Baixa o drops.js oficial, extrai mapeamento unitId → localização formatada
 * e grava data/drops.json com o formato:
 *   { "734": "Tower of Law - Gates of Justice | Story Island (Cap. 4)" }
 *
 * Uso: node syncDrops.js
 */

"use strict";
const https = require("https");
const fs    = require("fs");
const path  = require("path");

const DROPS_URL = "https://optc-db.github.io/common/data/drops.js";
const OUT_PATH  = path.join(__dirname, "data", "drops.json");

// ─────────────────────────────────────────────────────────────────────────────
function fetchText(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { "User-Agent": "Mozilla/5.0 (optc-sync)" } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return fetchText(res.headers.location).then(resolve).catch(reject);
      }
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end",  () => resolve({ status: res.statusCode, body }));
    }).on("error", reject);
  });
}

// ─────────────────────────────────────────────────────────────────────────────
function parseDropsJs(src) {
  const window = {};
  // eslint-disable-next-line no-new-func
  new Function("window", src)(window);
  if (!window.drops) throw new Error("window.drops not found after eval");
  return window.drops;
}

// ─────────────────────────────────────────────────────────────────────────────
/**
 * Format a raw stage-difficulty key into a human-readable difficulty label.
 *   '1' → 'Cap. 1'
 *   '4th Stage' → '4th Stage'   (Special category uses string keys)
 *   'Completion Units' → 'Conclusão'
 */
function diffLabel(key) {
  if (key === "Completion Units") return "Conclusão";
  if (/^\d+$/.test(key))          return `Cap. ${key}`;
  return key; // e.g. '4th Stage'
}

// ─────────────────────────────────────────────────────────────────────────────
/**
 * Build { unitId: "Stage Name | Category (Diff)" }.
 * For each unit, stores the FIRST (lowest difficulty) location found,
 * with category priority: Story Island first, then event modes, then other.
 */
function buildDropMap(drops) {
  const PRIORITY = [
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

  const ordered = [
    ...PRIORITY.filter((c) => drops[c]),
    ...Object.keys(drops).filter((c) => !PRIORITY.includes(c)),
  ];

  const map = {};

  for (const category of ordered) {
    const stages = drops[category];
    if (!Array.isArray(stages)) continue;

    for (const stage of stages) {
      const stageName = stage.name || stage.dropID || "(unknown)";

      // Collect (difficulty key, unitId) pairs — numeric keys first, then special
      const DROP_KEYS = Object.keys(stage)
        .filter((k) => Array.isArray(stage[k]) && k !== "thumb");

      // Sort: numeric keys ascending first, then string keys, Completion Units last
      DROP_KEYS.sort((a, b) => {
        const aNum = /^\d+$/.test(a);
        const bNum = /^\d+$/.test(b);
        if (aNum && bNum) return parseInt(a) - parseInt(b);
        if (aNum) return -1;
        if (bNum) return 1;
        if (a === "Completion Units") return 1;
        if (b === "Completion Units") return -1;
        return 0;
      });

      for (const key of DROP_KEYS) {
        const diff = diffLabel(key);
        const location = `${stageName} | ${category} (${diff})`;

        for (const rawId of stage[key]) {
          const id = String(rawId);
          if (!map[id]) map[id] = location; // first occurrence wins
        }
      }
    }
  }

  return map;
}

// ─────────────────────────────────────────────────────────────────────────────
(async () => {
  console.log("⬇  Baixando drops.js …");
  const { status, body } = await fetchText(DROPS_URL);
  console.log(`   HTTP ${status} | ${(body.length / 1024).toFixed(1)} KB`);

  console.log("⚙  Parseando window.drops …");
  const drops = parseDropsJs(body);
  const categories = Object.keys(drops);
  console.log(`   Categorias (${categories.length}): ${categories.join(", ")}`);

  console.log("🗺  Construindo mapa unitId → localização …");
  const dropMap = buildDropMap(drops);
  const total = Object.keys(dropMap).length;
  console.log(`   ${total} personagens mapeados`);

  // Distribution by category
  const catCount = {};
  Object.values(dropMap).forEach((loc) => {
    const cat = loc.split(" | ")[1]?.split(" (")[0] ?? "?";
    catCount[cat] = (catCount[cat] || 0) + 1;
  });
  console.log("\n   Unidades por categoria:");
  Object.entries(catCount)
    .sort((a, b) => b[1] - a[1])
    .forEach(([k, v]) => console.log(`     ${String(v).padStart(4)}  ${k}`));

  // Spot-checks
  const CHECKS = { "734": "Kumadori", "28": "Luffy", "739": "Nico Robin (Enies)" };
  console.log("\n🔍 Spot-checks:");
  for (const [id, name] of Object.entries(CHECKS)) {
    console.log(`   ${id} (${name}): ${dropMap[id] ?? "não encontrado"}`);
  }

  fs.writeFileSync(OUT_PATH, JSON.stringify(dropMap, null, 2), "utf-8");
  const sizeKB = (fs.statSync(OUT_PATH).size / 1024).toFixed(1);
  console.log(`\n✅  ${OUT_PATH} gravado (${sizeKB} KB)`);
  console.log('   Para atualizar, execute: node syncDrops.js');
})().catch((err) => {
  console.error("❌ Fatal:", err.message);
  process.exit(1);
});
