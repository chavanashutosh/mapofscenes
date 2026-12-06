import { copyFileSync, readFileSync, writeFileSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
const locationsPath = path.join(root, "data", "locations.json");
const backupPath = path.join(root, "data", `locations.backup-dedupe-${Date.now()}.json`);

const DUPLICATE_DISTANCE_M = 100;

function normalizeTitle(title) {
  return String(title || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function toRadians(deg) {
  return (deg * Math.PI) / 180;
}

function distanceMeters(a, b) {
  const R = 6371000;
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function mediaScore(loc) {
  let score = 0;
  if (loc.imageUrl?.trim()) score += 2;
  if (loc.posterUrl?.trim()) score += 2;
  if (loc.imageCredit?.trim()) score += 1;
  if (loc.summary?.trim()) score += 1;
  // Prefer cleaner ids without numeric suffixes
  if (!/-\d+$/.test(loc.id)) score += 1;
  return score;
}

function prefer(a, b) {
  const sa = mediaScore(a);
  const sb = mediaScore(b);
  if (sa !== sb) return sa > sb ? a : b;
  return a.id.localeCompare(b.id) <= 0 ? a : b;
}

function exactKey(loc) {
  return [
    normalizeTitle(loc.title),
    String(loc.name || "")
      .toLowerCase()
      .trim(),
    Number(loc.lat),
    Number(loc.lng),
  ].join("|");
}

const locations = JSON.parse(readFileSync(locationsPath, "utf8"));
copyFileSync(locationsPath, backupPath);
console.log(`Backup: ${backupPath}`);
console.log(`Input: ${locations.length} locations`);

const removeIds = new Set();

// Exact name+title+coords duplicates
const byExact = new Map();
for (const loc of locations) {
  const key = exactKey(loc);
  const list = byExact.get(key) ?? [];
  list.push(loc);
  byExact.set(key, list);
}

for (const group of byExact.values()) {
  if (group.length < 2) continue;
  let keeper = group[0];
  for (let i = 1; i < group.length; i++) {
    keeper = prefer(keeper, group[i]);
  }
  for (const loc of group) {
    if (loc.id !== keeper.id) removeIds.add(loc.id);
  }
}

// Same normalized title within 100m (union-find lite via pairwise)
const remaining = locations.filter((loc) => !removeIds.has(loc.id));
const byTitle = new Map();
for (const loc of remaining) {
  const key = normalizeTitle(loc.title);
  if (!key) continue;
  const list = byTitle.get(key) ?? [];
  list.push(loc);
  byTitle.set(key, list);
}

for (const group of byTitle.values()) {
  if (group.length < 2) continue;

  const parent = new Map(group.map((loc) => [loc.id, loc.id]));
  const find = (id) => {
    let cur = id;
    while (parent.get(cur) !== cur) cur = parent.get(cur);
    return cur;
  };
  const unite = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };

  for (let i = 0; i < group.length; i++) {
    for (let j = i + 1; j < group.length; j++) {
      if (distanceMeters(group[i], group[j]) <= DUPLICATE_DISTANCE_M) {
        unite(group[i].id, group[j].id);
      }
    }
  }

  const clusters = new Map();
  for (const loc of group) {
    const root = find(loc.id);
    const list = clusters.get(root) ?? [];
    list.push(loc);
    clusters.set(root, list);
  }

  for (const cluster of clusters.values()) {
    if (cluster.length < 2) continue;
    let keeper = cluster[0];
    for (let i = 1; i < cluster.length; i++) {
      keeper = prefer(keeper, cluster[i]);
    }
    for (const loc of cluster) {
      if (loc.id !== keeper.id) removeIds.add(loc.id);
    }
  }
}

const next = locations.filter((loc) => !removeIds.has(loc.id));
writeFileSync(locationsPath, `${JSON.stringify(next, null, 2)}\n`, "utf8");

console.log(`Removed: ${removeIds.size}`);
console.log(`Output: ${next.length} locations`);
if (removeIds.size) {
  console.log(
    "Sample removed ids:",
    [...removeIds].slice(0, 20).join(", "),
  );
}
