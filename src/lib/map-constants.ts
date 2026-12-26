/** Sidebar list + bootstrap skip below this zoom (desktop). */
export const LIST_ZOOM_MIN = 6;

export const DEFAULT_DESKTOP_VIEW = {
  center: [10, 50] as [number, number],
  zoom: 6,
};

export const LAST_MAP_VIEW_KEY = "mapofscenes-last-view";

export type SavedMapView = { center: [number, number]; zoom: number };

/** Read a saved map view from local storage. Bad values return null instead of crashing the map. */
export function parseSavedMapView(raw: string | null): SavedMapView | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { center?: unknown; zoom?: unknown };
    if (!Array.isArray(parsed.center) || parsed.center.length !== 2) return null;
    const [lng, lat] = parsed.center;
    const zoom = parsed.zoom;
    if (typeof lng !== "number" || typeof lat !== "number" || typeof zoom !== "number") {
      return null;
    }
    if (!Number.isFinite(lng) || !Number.isFinite(lat) || !Number.isFinite(zoom)) return null;
    if (lng < -180 || lng > 180 || lat < -90 || lat > 90) return null;
    if (zoom < LIST_ZOOM_MIN || zoom > 22) return null;
    return { center: [lng, lat], zoom };
  } catch {
    return null;
  }
}
