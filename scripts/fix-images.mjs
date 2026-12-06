import { readFileSync, writeFileSync } from "fs";

const titles = {
  "hobbiton-matamata": "Hobbiton_Movie_Set",
  "tongariro-mount-doom": "Mount_Ngauruhoe",
  "glenfinnan-viaduct": "Glenfinnan_Viaduct",
  "alnwick-castle": "Alnwick_Castle",
  "lacock-abbey": "Lacock_Abbey",
  "skellig-michael": "Skellig_Michael",
  "plaza-espana-seville": "Plaza_de_España,_Seville",
  "dubrovnik-kings-landing": "Dubrovnik",
  "thingvellir-got": "Þingvellir",
  "fjadrargljufur-iceland": "Fjaðrárgljúfur",
  "doune-castle": "Doune_Castle",
  "eilean-donan": "Eilean_Donan",
  "petra-treasury": "Al-Khazneh",
  "monument-valley": "Monument_Valley",
  "griffith-observatory": "Griffith_Observatory",
  "rocky-steps": "Rocky_Steps",
  "tiffany-fifth-avenue": "Fifth_Avenue",
  "hotel-del-coronado": "Coronado,_California",
  "alcatraz": "Alcatraz_Island",
  "golden-gate-bridge": "Golden_Gate_Bridge",
  "sydney-opera-house": "Sydney_Harbour",
  "neuschwanstein": "Neuschwanstein_Castle",
  "hallstatt": "Hallstatt",
  "salar-de-uyuni": "Uyuni",
  "machu-picchu": "Machu_Picchu",
  "table-mountain": "Cape_Town",
  "pont-alexandre": "Pont_Alexandre_III",
  "trinity-college-dublin": "Trinity_College_Dublin",
  "oxford-bodleian": "University_of_Oxford",
  "matamata-waitomo-nearby": "Waikato",
  "venice-rialto": "Rialto_Bridge",
  "prague-charles-bridge": "Prague",
};

function upgradeUrl(src) {
  if (!src) return null;
  return src.replace(/\/\d+px-/, "/1280px-").split("?")[0];
}

const locations = JSON.parse(readFileSync("data/locations.json", "utf8"));
const results = {};

for (const [id, title] of Object.entries(titles)) {
  try {
    const r = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`,
      { headers: { "User-Agent": "MapOfScenes/1.0 (local seed builder)" } },
    );
    if (!r.ok) {
      results[id] = `HTTP ${r.status}`;
      continue;
    }
    const j = await r.json();
    const src = upgradeUrl(j.originalimage?.source || j.thumbnail?.source);
    results[id] = src || "NOIMG";
    if (src) {
      const loc = locations.find((l) => l.id === id);
      if (loc) {
        loc.imageUrl = src;
        if (!loc.imageCredit) loc.imageCredit = "Wikimedia Commons / Wikipedia";
        if (!loc.imageLicence) loc.imageLicence = "See source page";
      }
    }
  } catch (e) {
    results[id] = `ERR ${e.message}`;
  }
  await new Promise((r) => setTimeout(r, 250));
}

writeFileSync("data/locations.json", JSON.stringify(locations, null, 2) + "\n");
console.log(JSON.stringify(results, null, 2));
