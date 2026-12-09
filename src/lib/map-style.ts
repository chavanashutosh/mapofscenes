import type { StyleSpecification } from "maplibre-gl";
import type { ResolvedTheme } from "@/lib/theme";

/** OpenFreeMap base styles we tint into Map of Scenes grades. */
export const BASE_STYLE_URL_DARK = "https://tiles.openfreemap.org/styles/dark";
export const BASE_STYLE_URL_LIGHT = "https://tiles.openfreemap.org/styles/liberty";

/** @deprecated Use BASE_STYLE_URL_DARK */
export const BASE_STYLE_URL = BASE_STYLE_URL_DARK;

/** Shared palette — keep in sync with the CSS custom properties in globals.css. */
export const MAP_COLORS = {
  movie: "#f2a541",
  series: "#4fc3c9",
  mixed: "#e8d9b8",
  selected: "#fff4e0",
  ink: "#07080b",
  clusterFill: "#10131a",
} as const;

export type MapPinColors = {
  movie: string;
  series: string;
  mixed: string;
  selected: string;
  ink: string;
  clusterFill: string;
  label: string;
  labelHalo: string;
  clusterCount: string;
  pointStrokeWidth: number;
  clusterStrokeWidth: number;
  /** Dark clusters are solid kind-colored discs. Light clusters are white. */
  clusterFillFromKind: boolean;
  /** Light cluster rings use the kind mix. Dark rings use the cream stroke. */
  clusterStrokeFromKind: boolean;
};

/** Pin/cluster paints tuned per basemap so markers stay readable. */
export function mapPinColors(theme: ResolvedTheme = "light"): MapPinColors {
  if (theme === "light") {
    return {
      movie: "#e08a14",
      series: "#0c8f98",
      mixed: "#a6843e",
      selected: "#1a1c22",
      ink: "#ffffff",
      clusterFill: "#ffffff",
      label: "#2a2e36",
      labelHalo: "rgba(255, 255, 255, 0.92)",
      clusterCount: "#1a1c22",
      pointStrokeWidth: 2.5,
      clusterStrokeWidth: 3,
      clusterFillFromKind: false,
      clusterStrokeFromKind: true,
    };
  }
  return {
    movie: "#f2a541",
    series: "#4fc3c9",
    mixed: "#e8d9b8",
    selected: "#fff4e0",
    ink: "#f4efe6",
    clusterFill: "#f2a541",
    label: "#f4efe6",
    labelHalo: "rgba(7, 8, 11, 0.92)",
    clusterCount: "#1b1206",
    pointStrokeWidth: 2,
    clusterStrokeWidth: 2,
    clusterFillFromKind: true,
    clusterStrokeFromKind: false,
  };
}

type PaintOverrides = Record<string, Record<string, unknown>>;

const LABEL_DARK = { "text-color": "#7d838e", "text-halo-color": "rgba(6, 7, 10, 0.9)" };
const LABEL_LIGHT = { "text-color": "#5a5f6a", "text-halo-color": "rgba(255, 255, 255, 0.85)" };

const OVERRIDES_DARK: PaintOverrides = {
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
  place_other: LABEL_DARK,
  place_suburb: LABEL_DARK,
  place_village: LABEL_DARK,
  place_town: LABEL_DARK,
  place_city: { ...LABEL_DARK, "text-color": "#8a909b" },
  place_city_large: { ...LABEL_DARK, "text-color": "#959ba6" },
  place_state: { ...LABEL_DARK, "text-color": "#5c626c" },
  place_country_other: { ...LABEL_DARK, "text-color": "#8b8579" },
  place_country_minor: { ...LABEL_DARK, "text-color": "#8b8579" },
  place_country_major: { ...LABEL_DARK, "text-color": "#9a9384" },
};

const OVERRIDES_LIGHT: PaintOverrides = {
  background: { "background-color": "#f4f1ea" },
  water: { "fill-color": "#c9d7e4" },
  waterway: { "line-color": "#b7c8d8" },
  landuse_residential: { "fill-color": "#ebe6dc" },
  landcover_wood: { "fill-color": "#d7e0d2" },
  landuse_park: { "fill-color": "#dce6d6" },
  building: { "fill-color": "#e4dfd4", "fill-outline-color": "#d0c9bb" },
  place_other: LABEL_LIGHT,
  place_suburb: LABEL_LIGHT,
  place_village: LABEL_LIGHT,
  place_town: LABEL_LIGHT,
  place_city: { ...LABEL_LIGHT, "text-color": "#3d4149" },
  place_city_large: { ...LABEL_LIGHT, "text-color": "#2f333a" },
  place_state: { ...LABEL_LIGHT, "text-color": "#6a707a" },
  place_country_other: { ...LABEL_LIGHT, "text-color": "#6b6458" },
  place_country_minor: { ...LABEL_LIGHT, "text-color": "#6b6458" },
  place_country_major: { ...LABEL_LIGHT, "text-color": "#4a453c" },
};

const stylePromises = new Map<
  ResolvedTheme,
  Promise<StyleSpecification | string>
>();

function gradeStyle(
  style: StyleSpecification,
  overrides: PaintOverrides,
): StyleSpecification {
  for (const layer of style.layers) {
    const override = overrides[layer.id];
    if (!override || !("paint" in layer)) continue;
    (layer as { paint?: Record<string, unknown> }).paint = {
      ...((layer as { paint?: Record<string, unknown> }).paint ?? {}),
      ...override,
    };
  }
  return style;
}

/**
 * Fetches the base style once per theme, re-grades its palette, and caches
 * the result so every map on the site shares the same look.
 */
export function loadCinematicStyle(
  theme: ResolvedTheme = "light",
): Promise<StyleSpecification | string> {
  const cached = stylePromises.get(theme);
  if (cached) return cached;

  const baseUrl =
    theme === "light" ? BASE_STYLE_URL_LIGHT : BASE_STYLE_URL_DARK;
  const overrides = theme === "light" ? OVERRIDES_LIGHT : OVERRIDES_DARK;

  const promise = fetch(baseUrl)
    .then((res) => {
      if (!res.ok) throw new Error(`style ${res.status}`);
      return res.json() as Promise<StyleSpecification>;
    })
    .then((style) => gradeStyle(style, overrides))
    .catch(() => {
      stylePromises.delete(theme);
      return baseUrl;
    });

  stylePromises.set(theme, promise);
  return promise;
}
