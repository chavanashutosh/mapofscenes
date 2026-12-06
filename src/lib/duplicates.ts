import type { FilmLocation } from "./types";

/** ~100 meters in degrees at mid-latitudes (conservative). */
export const DUPLICATE_DISTANCE_M = 100;

export function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** Haversine distance in meters. */
export function distanceMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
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

export function findNearbyDuplicate(
  candidate: { title: string; lat: number; lng: number },
  existing: FilmLocation[],
  maxMeters = DUPLICATE_DISTANCE_M,
): FilmLocation | null {
  const titleKey = normalizeTitle(candidate.title);
  if (!titleKey) return null;

  for (const loc of existing) {
    if (normalizeTitle(loc.title) !== titleKey) continue;
    if (distanceMeters(candidate, loc) <= maxMeters) {
      return loc;
    }
  }
  return null;
}

export type DuplicateCluster = {
  titleKey: string;
  title: string;
  locations: FilmLocation[];
};

/** Groups published locations that share a normalized title and sit within maxMeters of another in the group. */
export function findDuplicateClusters(
  locations: FilmLocation[],
  maxMeters = DUPLICATE_DISTANCE_M,
): DuplicateCluster[] {
  const byTitle = new Map<string, FilmLocation[]>();

  for (const loc of locations) {
    const key = normalizeTitle(loc.title);
    if (!key) continue;
    const list = byTitle.get(key) ?? [];
    list.push(loc);
    byTitle.set(key, list);
  }

  const clusters: DuplicateCluster[] = [];

  for (const [titleKey, group] of byTitle) {
    if (group.length < 2) continue;

    const linked = new Set<string>();
    const adjacency = new Map<string, Set<string>>();

    for (const loc of group) {
      adjacency.set(loc.id, new Set());
    }

    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const a = group[i];
        const b = group[j];
        if (distanceMeters(a, b) <= maxMeters) {
          adjacency.get(a.id)!.add(b.id);
          adjacency.get(b.id)!.add(a.id);
          linked.add(a.id);
          linked.add(b.id);
        }
      }
    }

    if (linked.size < 2) continue;

    const visited = new Set<string>();
    const byId = new Map(group.map((loc) => [loc.id, loc]));

    for (const id of linked) {
      if (visited.has(id)) continue;
      const stack = [id];
      const component: FilmLocation[] = [];
      visited.add(id);

      while (stack.length) {
        const current = stack.pop()!;
        const loc = byId.get(current);
        if (loc) component.push(loc);
        for (const next of adjacency.get(current) ?? []) {
          if (!visited.has(next) && linked.has(next)) {
            visited.add(next);
            stack.push(next);
          }
        }
      }

      if (component.length >= 2) {
        clusters.push({
          titleKey,
          title: component[0].title,
          locations: component,
        });
      }
    }
  }

  clusters.sort((a, b) => b.locations.length - a.locations.length || a.title.localeCompare(b.title));
  return clusters;
}
