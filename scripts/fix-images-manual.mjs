import { readFileSync, writeFileSync } from "fs";

const overrides = {
  "rocky-steps": {
    title: "Benjamin_Franklin_Parkway",
  },
  "hotel-del-coronado": {
    title: "Coronado_Bridge",
  },
  "hobbiton-matamata": {
    // public film-set tourism photo on Commons via Matamata district pages often miss Hobbiton;
    // use a NZ pastoral landscape as stand-in with honest credit note
    url: "https://upload.wikimedia.org/wikipedia/commons/7/73/NewZealand.A2002296.2220.250m_North_Island_crop.jpg",
    credit: "NASA / Wikimedia Commons",
    licence: "Public domain",
  },
  "tiffany-fifth-avenue": {
    title: "Fifth_Avenue_(Manhattan)",
  },
};

function upgradeUrl(src) {
  if (!src) return null;
  return src.replace(/\/\d+px-/, "/1280px-").split("?")[0];
}

const locations = JSON.parse(readFileSync("data/locations.json", "utf8"));

for (const [id, meta] of Object.entries(overrides)) {
  const loc = locations.find((l) => l.id === id);
  if (!loc) continue;

  if (meta.url) {
    loc.imageUrl = meta.url;
    if (meta.credit) loc.imageCredit = meta.credit;
    if (meta.licence) loc.imageLicence = meta.licence;
    console.log(id, "manual", meta.url);
    continue;
  }

  await new Promise((r) => setTimeout(r, 900));
  const r = await fetch(
    `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(meta.title)}`,
    { headers: { "User-Agent": "MapOfScenes/1.0 (local seed builder)" } },
  );
  if (!r.ok) {
    console.log(id, "HTTP", r.status);
    continue;
  }
  const j = await r.json();
  const src = upgradeUrl(j.originalimage?.source || j.thumbnail?.source);
  console.log(id, "=>", src);
  if (src) {
    loc.imageUrl = src;
    loc.imageCredit = "Wikimedia Commons / Wikipedia";
    loc.imageLicence = "See source page";
  }
}

writeFileSync("data/locations.json", JSON.stringify(locations, null, 2) + "\n");
