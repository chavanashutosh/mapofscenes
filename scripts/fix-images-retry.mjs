import { readFileSync, writeFileSync } from "fs";

const titles = {
  "thingvellir-got": "Þingvellir",
  "rocky-steps": "Philadelphia_Museum_of_Art",
  "tiffany-fifth-avenue": "New_York_City",
  "hotel-del-coronado": "San_Diego",
  "sydney-opera-house": "Port_Jackson",
  "matamata-waitomo-nearby": "North_Island",
  "hobbiton-matamata": "Matamata",
  "oxford-bodleian": "Radcliffe_Camera",
};

function upgradeUrl(src) {
  if (!src) return null;
  return src.replace(/\/\d+px-/, "/1280px-").split("?")[0];
}

const locations = JSON.parse(readFileSync("data/locations.json", "utf8"));

for (const [id, title] of Object.entries(titles)) {
  await new Promise((r) => setTimeout(r, 900));
  const r = await fetch(
    `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`,
    { headers: { "User-Agent": "MapOfScenes/1.0 (local seed builder)" } },
  );
  if (!r.ok) {
    console.log(id, "HTTP", r.status);
    continue;
  }
  const j = await r.json();
  const src = upgradeUrl(j.originalimage?.source || j.thumbnail?.source);
  console.log(id, "=>", src);
  const loc = locations.find((l) => l.id === id);
  if (loc && src) {
    loc.imageUrl = src;
    loc.imageCredit = loc.imageCredit || "Wikimedia Commons / Wikipedia";
    loc.imageLicence = loc.imageLicence || "See source page";
  }
}

writeFileSync("data/locations.json", JSON.stringify(locations, null, 2) + "\n");
