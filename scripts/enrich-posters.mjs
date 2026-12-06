import { readFileSync, writeFileSync } from "fs";

const POSTER_CREDIT = "Wikipedia / studio artwork";
const POSTER_LICENCE =
  "May be copyrighted — shown for identification only";

/** Map location id → Wikipedia page title for poster lookup */
const wikiTitles = {
  "hobbiton-matamata": "The_Lord_of_the_Rings:_The_Fellowship_of_the_Ring",
  "tongariro-mount-doom": "The_Lord_of_the_Rings:_The_Fellowship_of_the_Ring",
  "glenfinnan-viaduct": "Harry_Potter_and_the_Chamber_of_Secrets_(film)",
  "alnwick-castle": "Harry_Potter_and_the_Philosopher%27s_Stone_(film)",
  "lacock-abbey": "Harry_Potter_and_the_Philosopher%27s_Stone_(film)",
  "skellig-michael": "Star_Wars:_The_Force_Awakens",
  "plaza-espana-seville": "Star_Wars:_Episode_II_–_Attack_of_the_Clones",
  "dubrovnik-kings-landing": "Game_of_Thrones",
  "thingvellir-got": "Game_of_Thrones",
  "fjadrargljufur-iceland": "Game_of_Thrones",
  "doune-castle": "Outlander_(TV_series)",
  "eilean-donan": "Highlander_(film)",
  "petra-treasury": "Indiana_Jones_and_the_Last_Crusade",
  "monument-valley": "Forrest_Gump",
  "griffith-observatory": "La_La_Land_(film)",
  "rocky-steps": "Rocky_(film)",
  "tiffany-fifth-avenue": "Breakfast_at_Tiffany%27s_(film)",
  "hotel-del-coronado": "Some_Like_It_Hot",
  "alcatraz": "Escape_from_Alcatraz_(film)",
  "golden-gate-bridge": "Vertigo_(film)",
  "sydney-opera-house": "Mission:_Impossible_2",
  "neuschwanstein": "Chitty_Chitty_Bang_Bang",
  "hallstatt": "The_Man_with_the_Iron_Fists",
  "salar-de-uyuni": "Star_Wars:_The_Last_Jedi",
  "machu-picchu": "Secret_of_the_Incas",
  "table-mountain": "Blood_Diamond",
  "pont-alexandre": "Midnight_in_Paris",
  "trinity-college-dublin": "Normal_People_(TV_series)",
  "oxford-bodleian": "Harry_Potter_and_the_Philosopher%27s_Stone_(film)",
  "matamata-waitomo-nearby": "The_Last_Samurai",
  "venice-rialto": "The_Italian_Job_(2003_film)",
  "prague-charles-bridge": "Mission:_Impossible_–_Ghost_Protocol",
};

function upgradeUrl(src) {
  if (!src) return null;
  return src.replace(/\/\d+px-/, "/500px-").split("?")[0];
}

async function fetchPoster(pageTitle) {
  const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${pageTitle}`;
  const res = await fetch(url, {
    headers: { "User-Agent": "MapOfScenes/1.0 (poster enricher)" },
  });
  if (!res.ok) return null;
  const json = await res.json();
  return upgradeUrl(json.originalimage?.source || json.thumbnail?.source);
}

const locations = JSON.parse(readFileSync("data/locations.json", "utf8"));
const cache = new Map();

for (const loc of locations) {
  const page = wikiTitles[loc.id];
  if (!page) {
    console.log(loc.id, "NO_WIKI_MAP");
    continue;
  }

  let poster = cache.get(page);
  if (poster === undefined) {
    await new Promise((r) => setTimeout(r, 400));
    poster = await fetchPoster(page);
    cache.set(page, poster);
  }

  if (poster) {
    loc.posterUrl = poster;
    loc.posterCredit = POSTER_CREDIT;
    loc.posterLicence = POSTER_LICENCE;
    console.log(loc.id, "OK", poster.slice(0, 80));
  } else {
    console.log(loc.id, "FAIL");
  }
}

writeFileSync("data/locations.json", JSON.stringify(locations, null, 2) + "\n");
console.log("done");
