import { readFileSync, writeFileSync } from "fs";

const POSTER_CREDIT = "Wikipedia / studio artwork";
const POSTER_LICENCE =
  "May be copyrighted — shown for identification only";

const retries = {
  "dubrovnik-kings-landing": "Game_of_Thrones_(season_1)",
  "thingvellir-got": "Game_of_Thrones_(season_1)",
  "fjadrargljufur-iceland": "Game_of_Thrones_(season_1)",
  "trinity-college-dublin": "Normal_People",
  "rocky-steps": "Rocky_(1976_film)",
};

function upgradeUrl(src) {
  if (!src) return null;
  return src.replace(/\/\d+px-/, "/500px-").split("?")[0];
}

const locations = JSON.parse(readFileSync("data/locations.json", "utf8"));
const cache = new Map();

for (const [id, page] of Object.entries(retries)) {
  const loc = locations.find((l) => l.id === id);
  if (!loc) {
    console.log(id, "MISSING_LOC");
    continue;
  }
  let poster = cache.get(page);
  if (poster === undefined) {
    await new Promise((r) => setTimeout(r, 500));
    const res = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${page}`,
      { headers: { "User-Agent": "MapOfScenes/1.0 (poster enricher)" } },
    );
    if (!res.ok) {
      console.log(id, "HTTP", res.status);
      cache.set(page, null);
      continue;
    }
    const json = await res.json();
    poster = upgradeUrl(json.originalimage?.source || json.thumbnail?.source);
    cache.set(page, poster);
  }
  if (poster) {
    loc.posterUrl = poster;
    loc.posterCredit = POSTER_CREDIT;
    loc.posterLicence = POSTER_LICENCE;
    console.log(id, "OK", poster.slice(0, 90));
  } else {
    console.log(id, "FAIL");
  }
}

writeFileSync("data/locations.json", JSON.stringify(locations, null, 2) + "\n");
