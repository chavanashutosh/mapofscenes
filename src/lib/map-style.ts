import type { StyleSpecification } from "maplibre-gl";

/** OpenFreeMap base style we tint into the Map of Scenes "night grade". */
export const BASE_STYLE_URL = "https://tiles.openfreemap.org/styles/dark";

/** Shared palette — keep in sync with the CSS custom properties in globals.css. */
export const MAP_COLORS = {
  movie: "#f2a541",
  series: "#4fc3c9",
  mixed: "#e8d9b8",
  selected: "#fff4e0",
  ink: "#07080b",
  clusterFill: "#10131a",
} as const;

type PaintOverrides = Record<string, Record<string, unknown>>;

const LABEL = { "text-color": "#7d838e", "text-halo-color": "rgba(6, 7, 10, 0.9)" };

const OVERRIDES: PaintOverrides = {
  background: { "background-color": "#090b0f" },
  water: { "fill-color": "#0c1219" },
  waterway: { "line-color": "#0c1219" },
  landcover_ice_shelf: { "fill-color": "#0f1217" },
  landcover_glacier: { "fill-color": "#0f1217" },
  landuse_residential: { "fill-color": "#0c0e13" },
  landcover_wood: { "fill-color": "#0e1216" },
  landuse_park: { "fill-color": "#0e1317" },
  building: { "fill-color": "#0e1016", "fill-outline-color": "#171a21" },
  boundary_state: { "line-color": "#1b1f27" },
  "boundary_country_z0-4": { "line-color": "#2a2f39" },
  "boundary_country_z5-": { "line-color": "#2a2f39" },
  water_name: { "text-color": "#33465a", "text-halo-color": "rgba(0, 0, 0, 0)" },
  place_other: LABEL,
  place_suburb: LABEL,
  place_village: LABEL,
  place_town: LABEL,
  place_city: { ...LABEL, "text-color": "#8a909b" },
  place_city_large: { ...LABEL, "text-color": "#959ba6" },
  place_state: { ...LABEL, "text-color": "#5c626c" },
  place_country_other: { ...LABEL, "text-color": "#8b8579" },
  place_country_minor: { ...LABEL, "text-color": "#8b8579" },
  place_country_major: { ...LABEL, "text-color": "#9a9384" },
};

let stylePromise: Promise<StyleSpecification | string> | null = null;

/**
 * Fetches the base style once, re-grades its palette, and caches the result so
 * every map on the site (explore, detail, contribute) shares the same look.
 * Falls back to the untouched base style URL if the fetch fails.
 */
export function loadCinematicStyle(): Promise<StyleSpecification | string> {
  if (!stylePromise) {
    stylePromise = fetch(BASE_STYLE_URL)
      .then((res) => {
        if (!res.ok) throw new Error(`style ${res.status}`);
        return res.json() as Promise<StyleSpecification>;
      })
      .then((style) => {
        for (const layer of style.layers) {
          const override = OVERRIDES[layer.id];
          if (!override || !("paint" in layer)) continue;
          (layer as { paint?: Record<string, unknown> }).paint = {
            ...((layer as { paint?: Record<string, unknown> }).paint ?? {}),
            ...override,
          };
        }
        return style;
      })
      .catch(() => {
        stylePromise = null;
        return BASE_STYLE_URL;
      });
  }
  return stylePromise;
}
