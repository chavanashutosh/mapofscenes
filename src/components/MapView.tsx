"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import maplibregl, {
  type ExpressionSpecification,
  type GeoJSONSource,
  type Map as MapLibreMap,
  type MapGeoJSONFeature,
  type MapMouseEvent,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  loadCinematicStyle,
  mapPinColors,
  type MapPinColors,
} from "@/lib/map-style";
import { resolveTheme, type ResolvedTheme } from "@/lib/theme";
import {
  DEFAULT_DESKTOP_VIEW,
  LAST_MAP_VIEW_KEY,
} from "@/lib/map-constants";
import type { FilmLocation } from "@/lib/types";

function readDocumentTheme(): ResolvedTheme {
  if (typeof document === "undefined") return "light";
  const attr = document.documentElement.getAttribute("data-theme");
  if (attr === "light" || attr === "dark") return attr;
  return resolveTheme("light");
}

function kindColorExpr(colors: MapPinColors): ExpressionSpecification {
  return ["match", ["get", "kind"], "series", colors.series, colors.movie];
}

function clusterColorExpr(colors: MapPinColors): ExpressionSpecification {
  return [
    "interpolate",
    ["linear"],
    ["/", ["get", "movies"], ["get", "point_count"]],
    0,
    colors.series,
    0.5,
    colors.mixed,
    1,
    colors.movie,
  ];
}

type Bounds = {
  west: number;
  south: number;
  east: number;
  north: number;
};

export type MapInsets = { top: number; right: number; bottom: number; left: number };

export type MapFeatureCollection = GeoJSON.FeatureCollection;

type Props = {
  locations?: FilmLocation[];
  /** Prebuilt viewport GeoJSON (server clusters/points). Disables client clustering. */
  featureCollection?: MapFeatureCollection | null;
  selectedId?: string | null;
  selectedIds?: string[];
  /** Explicit selected locations (may be outside `locations`, e.g. filtered out). */
  selectedLocations?: FilmLocation[];
  onSelect: (location: FilmLocation) => void;
  flyToLocation?: FilmLocation | null;
  flyToBounds?: Bounds | null;
  /** Zoom used when flying to a single location. */
  flyZoom?: number;
  /** Screen-space padding so flown-to points are not hidden under overlays. */
  insets?: MapInsets;
  interactivePick?: boolean;
  onMapClick?: (coords: { lat: number; lng: number }) => void;
  /** Fired after pan/zoom settles — used for viewport pin fetches. */
  onViewportChange?: (view: { bounds: Bounds; zoom: number }) => void;
  pickMarker?: { lat: number; lng: number } | null;
  className?: string;
  initialView?: { center: [number, number]; zoom: number };
  /** Skip blur/glow layers and idle pulse — used on phones. */
  liteVisuals?: boolean;
};

const SOURCE_ID = "film-locations";
const SELECTED_SOURCE_ID = "film-selected";
const CLUSTER_GLOW_LAYER = "clusters-glow";
const CLUSTER_LAYER = "clusters";
const CLUSTER_COUNT_LAYER = "cluster-count";
const CLUSTER_HIT_LAYER = "clusters-hit";
const POINT_GLOW_LAYER = "unclustered-glow";
const POINT_LAYER = "unclustered-point";
const POINT_LABEL_LAYER = "unclustered-label";
const POINT_HIT_LAYER = "unclustered-hit";
const SELECTED_PULSE_LAYER = "selected-pulse";
const SELECTED_RING_LAYER = "selected-ring";
const SELECTED_DOT_LAYER = "selected-dot";
const SELECTED_HIT_LAYER = "selected-hit";

/** Invisible hit radius — larger than visible dots so taps/clicks register reliably. */
const POINT_HIT_RADIUS = 18;
const SELECTED_HIT_RADIUS = 22;

const ZERO_INSETS: MapInsets = { top: 0, right: 0, bottom: 0, left: 0 };

function toFeatures(locations: FilmLocation[]) {
  return {
    type: "FeatureCollection" as const,
    features: locations.map((loc, index) => ({
      type: "Feature" as const,
      id: index,
      properties: { id: loc.id, kind: loc.kind, title: loc.title },
      geometry: {
        type: "Point" as const,
        coordinates: [loc.lng, loc.lat] as [number, number],
      },
    })),
  };
}

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function tipContent(lines: { text: string; className: string }[]) {
  const root = document.createElement("div");
  for (const line of lines) {
    const el = document.createElement("div");
    el.className = line.className;
    el.textContent = line.text;
    root.appendChild(el);
  }
  return root;
}

export default function MapView({
  locations = [],
  featureCollection = null,
  selectedId = null,
  selectedIds,
  selectedLocations,
  onSelect,
  flyToLocation,
  flyToBounds = null,
  flyZoom = 9,
  insets = ZERO_INSETS,
  interactivePick = false,
  onMapClick,
  onViewportChange,
  pickMarker,
  className,
  initialView,
  liteVisuals = false,
}: Props) {
  const tChrome = useTranslations("Chrome");
  const tLocation = useTranslations("Location");
  const activeIds = useMemo(
    () => selectedIds ?? (selectedId ? [selectedId] : []),
    [selectedIds, selectedId],
  );
  const activeIdsKey = activeIds.join("|");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const locationsRef = useRef(locations);
  const featureCollectionRef = useRef(featureCollection);
  const selectedRef = useRef<FilmLocation[]>([]);
  const onSelectRef = useRef(onSelect);
  const onMapClickRef = useRef(onMapClick);
  const onViewportChangeRef = useRef(onViewportChange);
  const insetsRef = useRef(insets);
  const initialViewRef = useRef(initialView);
  const liteVisualsRef = useRef(liteVisuals);
  const pickMarkerRef = useRef<maplibregl.Marker | null>(null);
  const pulseFrameRef = useRef(0);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  const selected = useMemo(() => {
    if (selectedLocations) return selectedLocations;
    if (activeIds.length === 0) return [];
    const ids = new Set(activeIds);
    return locations.filter((loc) => ids.has(loc.id));
  }, [selectedLocations, activeIds, locations]);

  useLayoutEffect(() => {
    locationsRef.current = locations;
    featureCollectionRef.current = featureCollection;
    selectedRef.current = selected;
    onSelectRef.current = onSelect;
    onMapClickRef.current = onMapClick;
    onViewportChangeRef.current = onViewportChange;
    insetsRef.current = insets;
    liteVisualsRef.current = liteVisuals;
  });

  // Create the map once (per pick-mode).
  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;
    let cancelled = false;
    let cleanup: (() => void) | null = null;
    let theme: ResolvedTheme = readDocumentTheme();

    void loadCinematicStyle(theme).then((style) => {
      if (cancelled || !containerRef.current) return;
      const view = initialViewRef.current ?? DEFAULT_DESKTOP_VIEW;
      const map = new maplibregl.Map({
        container,
        style,
        center: view.center,
        zoom: view.zoom,
        minZoom: 1.2,
        attributionControl: { compact: true },
        fadeDuration: 180,
      });
      mapRef.current = map;
      map.addControl(
        new maplibregl.NavigationControl({ showCompass: false }),
        "bottom-right",
      );

      const tip = new maplibregl.Popup({
        closeButton: false,
        closeOnClick: false,
        offset: 14,
        className: "map-tip",
        maxWidth: "260px",
      });

      let hoveredId: number | string | null = null;
      const clearHover = () => {
        if (hoveredId != null && map.getSource(SOURCE_ID)) {
          map.setFeatureState({ source: SOURCE_ID, id: hoveredId }, { hover: false });
        }
        hoveredId = null;
        tip.remove();
        map.getCanvas().style.cursor = interactivePick ? "crosshair" : "";
      };

      const clusterRadius: ExpressionSpecification = [
        "step",
        ["get", "point_count"],
        20,
        10,
        26,
        50,
        34,
        200,
        42,
        800,
        50,
      ];

      const paintPins = () => {
        if (!map.getLayer(CLUSTER_LAYER)) return;
        const colors = mapPinColors(theme);
        const kindColor = kindColorExpr(colors);
        const clusterColor = clusterColorExpr(colors);
        const clusterFill = colors.clusterFillFromKind ? clusterColor : colors.clusterFill;
        const clusterStroke = colors.clusterStrokeFromKind ? clusterColor : colors.ink;
        const pointStroke: ExpressionSpecification = [
          "case",
          ["boolean", ["feature-state", "hover"], false],
          colors.selected,
          colors.ink,
        ];
        if (map.getLayer(CLUSTER_GLOW_LAYER)) {
          map.setPaintProperty(CLUSTER_GLOW_LAYER, "circle-color", clusterColor);
        }
        map.setPaintProperty(CLUSTER_LAYER, "circle-color", clusterFill);
        map.setPaintProperty(CLUSTER_LAYER, "circle-stroke-color", clusterStroke);
        map.setPaintProperty(CLUSTER_LAYER, "circle-stroke-width", colors.clusterStrokeWidth);
        map.setPaintProperty(CLUSTER_COUNT_LAYER, "text-color", colors.clusterCount);
        if (map.getLayer(POINT_GLOW_LAYER)) {
          map.setPaintProperty(POINT_GLOW_LAYER, "circle-color", kindColor);
        }
        map.setPaintProperty(POINT_LAYER, "circle-color", kindColor);
        map.setPaintProperty(POINT_LAYER, "circle-stroke-width", colors.pointStrokeWidth);
        map.setPaintProperty(POINT_LAYER, "circle-stroke-color", pointStroke);
        map.setPaintProperty(POINT_LABEL_LAYER, "text-color", colors.label);
        map.setPaintProperty(POINT_LABEL_LAYER, "text-halo-color", colors.labelHalo);
        map.setPaintProperty(SELECTED_PULSE_LAYER, "circle-color", kindColor);
        map.setPaintProperty(SELECTED_RING_LAYER, "circle-stroke-color", colors.selected);
        map.setPaintProperty(SELECTED_DOT_LAYER, "circle-color", kindColor);
        map.setPaintProperty(SELECTED_DOT_LAYER, "circle-stroke-color", colors.ink);
        map.setPaintProperty(SELECTED_DOT_LAYER, "circle-stroke-width", colors.pointStrokeWidth);
      };

      const applyLayers = () => {
        if (map.getSource(SOURCE_ID)) {
          const serverData = featureCollectionRef.current;
          (map.getSource(SOURCE_ID) as GeoJSONSource).setData(
            serverData ?? toFeatures(locationsRef.current),
          );
          (map.getSource(SELECTED_SOURCE_ID) as GeoJSONSource | undefined)?.setData(
            toFeatures(selectedRef.current),
          );
          paintPins();
          return;
        }

        const serverData = featureCollectionRef.current;
        map.addSource(SOURCE_ID, {
          type: "geojson",
          data: serverData ?? toFeatures(locationsRef.current),
          ...(serverData
            ? {}
            : {
                cluster: true,
                clusterMaxZoom: 11,
                clusterRadius: 46,
                clusterProperties: {
                  movies: ["+", ["case", ["==", ["get", "kind"], "movie"], 1, 0]],
                },
              }),
        });
        map.addSource(SELECTED_SOURCE_ID, {
          type: "geojson",
          data: toFeatures(selectedRef.current),
        });

        const lite = liteVisualsRef.current;
        const colors = mapPinColors(theme);
        const kindColor = kindColorExpr(colors);
        const clusterColor = clusterColorExpr(colors);

        if (!lite) {
          map.addLayer({
            id: CLUSTER_GLOW_LAYER,
            type: "circle",
            source: SOURCE_ID,
            filter: ["has", "point_count"],
            paint: {
              "circle-color": clusterColor,
              "circle-radius": ["+", clusterRadius, 10],
              "circle-blur": 0.85,
              "circle-opacity": 0.28,
            },
          });
        }
        map.addLayer({
          id: CLUSTER_LAYER,
          type: "circle",
          source: SOURCE_ID,
          filter: ["has", "point_count"],
          paint: {
            "circle-color": colors.clusterFillFromKind ? clusterColor : colors.clusterFill,
            "circle-opacity": 1,
            "circle-radius": clusterRadius,
            "circle-stroke-width": colors.clusterStrokeWidth,
            "circle-stroke-color": colors.clusterStrokeFromKind ? clusterColor : colors.ink,
          },
        });
        map.addLayer({
          id: CLUSTER_COUNT_LAYER,
          type: "symbol",
          source: SOURCE_ID,
          filter: ["has", "point_count"],
          layout: {
            "text-field": "{point_count_abbreviated}",
            "text-size": ["step", ["get", "point_count"], 12, 50, 13, 200, 15],
            "text-font": ["Noto Sans Bold"],
            "text-allow-overlap": true,
          },
          paint: { "text-color": colors.clusterCount },
        });
        // Transparent hit target above cluster visuals for reliable taps.
        map.addLayer({
          id: CLUSTER_HIT_LAYER,
          type: "circle",
          source: SOURCE_ID,
          filter: ["has", "point_count"],
          paint: {
            "circle-radius": ["+", clusterRadius, 8],
            "circle-opacity": 0.001,
            "circle-color": "#000",
          },
        });

        if (!lite) {
          map.addLayer({
            id: POINT_GLOW_LAYER,
            type: "circle",
            source: SOURCE_ID,
            filter: ["!", ["has", "point_count"]],
            paint: {
              "circle-color": kindColor,
              "circle-radius": ["interpolate", ["linear"], ["zoom"], 3, 12, 14, 20],
              "circle-blur": 1,
              "circle-opacity": [
                "case",
                ["boolean", ["feature-state", "hover"], false],
                0.65,
                0.32,
              ],
            },
          });
        }
        map.addLayer({
          id: POINT_LAYER,
          type: "circle",
          source: SOURCE_ID,
          filter: ["!", ["has", "point_count"]],
          paint: {
            "circle-color": kindColor,
            // One zoom interpolation only — a case of two interpolations is rejected
            // and the layer is never added.
            "circle-radius": [
              "interpolate",
              ["linear"],
              ["zoom"],
              3,
              ["case", ["boolean", ["feature-state", "hover"], false], 9, 7],
              14,
              ["case", ["boolean", ["feature-state", "hover"], false], 13, 11],
            ],
            "circle-stroke-width": colors.pointStrokeWidth,
            "circle-stroke-color": [
              "case",
              ["boolean", ["feature-state", "hover"], false],
              colors.selected,
              colors.ink,
            ],
          },
        });
        map.addLayer({
          id: POINT_LABEL_LAYER,
          type: "symbol",
          source: SOURCE_ID,
          filter: ["!", ["has", "point_count"]],
          minzoom: 10.5,
          layout: {
            "text-field": ["get", "title"],
            "text-font": ["Noto Sans Regular"],
            "text-size": 11,
            "text-offset": [0, 1.25],
            "text-anchor": "top",
            "text-max-width": 9,
            "text-optional": true,
          },
          paint: {
            "text-color": colors.label,
            "text-halo-color": colors.labelHalo,
            "text-halo-width": 1.4,
          },
        });
        // Transparent hit target — fixed radius avoids broken query hit-testing
        // on nested circle-radius expressions (glow/dot are visual only).
        map.addLayer({
          id: POINT_HIT_LAYER,
          type: "circle",
          source: SOURCE_ID,
          filter: ["!", ["has", "point_count"]],
          paint: {
            "circle-radius": POINT_HIT_RADIUS,
            "circle-opacity": 0.001,
            "circle-color": "#000",
          },
        });

        map.addLayer({
          id: SELECTED_PULSE_LAYER,
          type: "circle",
          source: SELECTED_SOURCE_ID,
          paint: {
            "circle-color": kindColor,
            "circle-radius": 14,
            "circle-opacity": selectedRef.current.length ? 0.25 : 0,
            "circle-blur": 0.4,
          },
        });
        map.addLayer({
          id: SELECTED_RING_LAYER,
          type: "circle",
          source: SELECTED_SOURCE_ID,
          paint: {
            "circle-color": "rgba(0,0,0,0)",
            "circle-radius": 12,
            "circle-stroke-width": 2,
            "circle-stroke-color": colors.selected,
          },
        });
        map.addLayer({
          id: SELECTED_DOT_LAYER,
          type: "circle",
          source: SELECTED_SOURCE_ID,
          paint: {
            "circle-color": kindColor,
            "circle-radius": 8,
            "circle-stroke-width": colors.pointStrokeWidth,
            "circle-stroke-color": colors.ink,
          },
        });
        map.addLayer({
          id: SELECTED_HIT_LAYER,
          type: "circle",
          source: SELECTED_SOURCE_ID,
          paint: {
            "circle-radius": SELECTED_HIT_RADIUS,
            "circle-opacity": 0.001,
            "circle-color": "#000",
          },
        });
        paintPins();
      };

      let loaded = false;
      map.on("load", () => {
        loaded = true;
        const pad = insetsRef.current;
        if (pad.left || pad.right || pad.top || pad.bottom) {
          map.jumpTo({ center: view.center, zoom: view.zoom, padding: pad });
        }
        applyLayers();
        setStatus("ready");
      });
      map.on("error", () => {
        // Tile hiccups after load are routine; only a failed initial load is fatal.
        if (!loaded && !map.isStyleLoaded()) setStatus("error");
      });

      // Pulse only while a location is selected — idle map skips the rAF loop.
      const animate = (time: number) => {
        if (!selectedRef.current.length) {
          pulseFrameRef.current = 0;
          if (map.getLayer(SELECTED_PULSE_LAYER)) {
            map.setPaintProperty(SELECTED_PULSE_LAYER, "circle-opacity", 0);
          }
          return;
        }
        if (map.getLayer(SELECTED_PULSE_LAYER)) {
          const t = (time % 1800) / 1800;
          map.setPaintProperty(SELECTED_PULSE_LAYER, "circle-radius", 12 + t * 22);
          map.setPaintProperty(SELECTED_PULSE_LAYER, "circle-opacity", 0.38 * (1 - t));
        }
        pulseFrameRef.current = requestAnimationFrame(animate);
      };
      const startPulse = () => {
        if (prefersReducedMotion() || pulseFrameRef.current) return;
        if (!selectedRef.current.length) return;
        pulseFrameRef.current = requestAnimationFrame(animate);
      };
      (map as MapLibreMap & { __startPulse?: () => void }).__startPulse = startPulse;
      startPulse();

      const zoomIntoCluster = (feature: MapGeoJSONFeature | undefined) => {
        if (feature?.geometry.type !== "Point") return;
        const center = feature.geometry.coordinates as [number, number];
        const clusterId = feature.properties?.cluster_id as number | undefined;
        const source = map.getSource(SOURCE_ID) as GeoJSONSource | undefined;
        if (clusterId != null && source?.getClusterExpansionZoom) {
          void source.getClusterExpansionZoom(clusterId).then((zoom) => {
            if (zoom == null) return;
            map.easeTo({
              center,
              zoom: zoom + 0.25,
              duration: prefersReducedMotion() ? 0 : 650,
            });
          });
          return;
        }
        // Server-side clusters: step zoom in toward the cell.
        map.easeTo({
          center,
          zoom: Math.min(map.getZoom() + 2.4, 14),
          duration: prefersReducedMotion() ? 0 : 650,
        });
      };

      const emitViewport = () => {
        const b = map.getBounds();
        const zoom = map.getZoom();
        const center = map.getCenter();
        try {
          localStorage.setItem(
            LAST_MAP_VIEW_KEY,
            JSON.stringify({
              center: [center.lng, center.lat],
              zoom,
            }),
          );
        } catch {
          /* ignore */
        }
        onViewportChangeRef.current?.({
          bounds: {
            west: b.getWest(),
            south: b.getSouth(),
            east: b.getEast(),
            north: b.getNorth(),
          },
          zoom,
        });
      };
      map.on("load", () => emitViewport());
      map.on("moveend", emitViewport);

      map.on("click", CLUSTER_HIT_LAYER, (e) => {
        e.originalEvent.stopPropagation();
        zoomIntoCluster(e.features?.[0]);
      });

      const locationFromFeature = (feature: MapGeoJSONFeature | undefined) => {
        const id = feature?.properties?.id as string | undefined;
        if (!id) return null;
        const match =
          selectedRef.current.find((loc) => loc.id === id) ??
          locationsRef.current.find((loc) => loc.id === id);
        if (match) return match;
        const props = feature?.properties;
        if (!props || feature?.geometry.type !== "Point") return null;
        const [lng, lat] = feature.geometry.coordinates as [number, number];
        return {
          id,
          name: String(props.name ?? ""),
          title: String(props.title ?? ""),
          kind: props.kind === "series" ? "series" : "movie",
          year: Number(props.year) || undefined,
          lat,
          lng,
          country: String(props.country ?? ""),
          summary: "",
          imageUrl: "",
          status: "published" as const,
        } satisfies FilmLocation;
      };

      map.on("click", POINT_HIT_LAYER, (e) => {
        e.originalEvent.stopPropagation();
        const match = locationFromFeature(e.features?.[0]);
        if (match) onSelectRef.current(match);
      });
      map.on("click", SELECTED_HIT_LAYER, (e) => {
        e.originalEvent.stopPropagation();
        const match = locationFromFeature(e.features?.[0]);
        if (match) onSelectRef.current(match);
      });

      map.on("mousemove", POINT_HIT_LAYER, (e) => {
        const feature = e.features?.[0];
        if (!feature || feature.geometry.type !== "Point") return;
        if (hoveredId !== feature.id) {
          if (hoveredId != null) {
            map.setFeatureState({ source: SOURCE_ID, id: hoveredId }, { hover: false });
          }
          hoveredId = feature.id ?? null;
          if (hoveredId != null) {
            map.setFeatureState({ source: SOURCE_ID, id: hoveredId }, { hover: true });
          }
          const loc = locationFromFeature(feature);
          if (loc) {
            tip
              .setLngLat(feature.geometry.coordinates as [number, number])
              .setDOMContent(
                tipContent([
                  {
                    text: `${loc.kind === "series" ? "Series" : "Film"}${loc.year ? ` · ${loc.year}` : ""}`,
                    className: `map-tip-kind is-${loc.kind}`,
                  },
                  { text: loc.title, className: "map-tip-title" },
                  { text: `${loc.name}${loc.country ? ` · ${loc.country}` : ""}`, className: "map-tip-place" },
                ]),
              )
              .addTo(map);
          }
        }
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", POINT_HIT_LAYER, clearHover);

      map.on("mousemove", CLUSTER_HIT_LAYER, (e) => {
        const feature = e.features?.[0];
        if (!feature || feature.geometry.type !== "Point") return;
        const count = Number(feature.properties?.point_count ?? 0);
        const movies = Number(feature.properties?.movies ?? 0);
        tip
          .setLngLat(feature.geometry.coordinates as [number, number])
          .setDOMContent(
            tipContent([
              { text: `${count.toLocaleString()} locations`, className: "map-tip-title" },
              {
                text: `${movies.toLocaleString()} film · ${(count - movies).toLocaleString()} series`,
                className: "map-tip-place",
              },
              { text: "Click to zoom in", className: "map-tip-hint" },
            ]),
          )
          .addTo(map);
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", CLUSTER_HIT_LAYER, clearHover);
      map.on("mouseenter", SELECTED_HIT_LAYER, () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", SELECTED_HIT_LAYER, () => {
        map.getCanvas().style.cursor = interactivePick ? "crosshair" : "";
      });
      map.on("movestart", () => tip.remove());

      const handleMapClick = (e: MapMouseEvent) => {
        if (!interactivePick) return;
        onMapClickRef.current?.({ lat: e.lngLat.lat, lng: e.lngLat.lng });
      };
      map.on("click", handleMapClick);
      if (interactivePick) map.getCanvas().style.cursor = "crosshair";

      const resizeObserver = new ResizeObserver(() => map.resize());
      resizeObserver.observe(container);

      // setStyle diffs away sources that are not in the new basemap, and it does
      // not emit style.load for that path. isStyleLoaded() also stays false until
      // every tile source is ready, so a guard on it misses the only event we get.
      // A full style reload fires style.load once the document is ready — early
      // enough to add circles, before tiles finish.
      const ensurePins = () => {
        if (cancelled || mapRef.current !== map) return;
        try {
          if (!map.getSource(SOURCE_ID)) applyLayers();
          else paintPins();
        } catch {
          // Style document is still swapping; style.load retries.
        }
      };
      map.on("styledata", ensurePins);
      map.on("style.load", ensurePins);

      const themeObserver = new MutationObserver(() => {
        const next = readDocumentTheme();
        if (next === theme) return;
        theme = next;
        void loadCinematicStyle(next).then((style) => {
          if (cancelled || mapRef.current !== map) return;
          const nextStyle =
            typeof style === "string" ? style : (JSON.parse(JSON.stringify(style)) as typeof style);
          map.setStyle(nextStyle, { diff: false });
        });
      });
      themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-theme"],
      });

      cleanup = () => {
        if (pulseFrameRef.current) cancelAnimationFrame(pulseFrameRef.current);
        pulseFrameRef.current = 0;
        resizeObserver.disconnect();
        themeObserver.disconnect();
        map.off("styledata", ensurePins);
        map.off("style.load", ensurePins);
        tip.remove();
        pickMarkerRef.current?.remove();
        pickMarkerRef.current = null;
        map.remove();
        mapRef.current = null;
      };
    });

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [interactivePick]);

  // Keep data in sync with filters / viewport payloads.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || status !== "ready") return;
    const data = featureCollection ?? toFeatures(locations);
    (map.getSource(SOURCE_ID) as GeoJSONSource | undefined)?.setData(data);
  }, [locations, featureCollection, status]);

  // Selection overlay — restart pulse only while something is selected.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || status !== "ready") return;
    (map.getSource(SELECTED_SOURCE_ID) as GeoJSONSource | undefined)?.setData(
      toFeatures(selected),
    );
    if (selected.length && !prefersReducedMotion()) {
      const start = (map as MapLibreMap & { __startPulse?: () => void }).__startPulse;
      start?.();
    } else if (pulseFrameRef.current) {
      cancelAnimationFrame(pulseFrameRef.current);
      pulseFrameRef.current = 0;
      if (map.getLayer(SELECTED_PULSE_LAYER)) {
        map.setPaintProperty(SELECTED_PULSE_LAYER, "circle-opacity", 0);
      }
    }
  }, [selected, activeIdsKey, status]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyToLocation || status !== "ready") return;
    const target = {
      center: [flyToLocation.lng, flyToLocation.lat] as [number, number],
      zoom: flyZoom,
      padding: insetsRef.current,
    };
    if (prefersReducedMotion()) map.jumpTo(target);
    else map.flyTo({ ...target, speed: 1.4, curve: 1.5, essential: true });
  }, [flyToLocation, flyZoom, status]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyToBounds || status !== "ready") return;
    const pad = insetsRef.current;
    map.fitBounds(
      [
        [flyToBounds.west, flyToBounds.south],
        [flyToBounds.east, flyToBounds.north],
      ],
      {
        padding: {
          top: pad.top + 56,
          right: pad.right + 56,
          bottom: pad.bottom + 56,
          left: pad.left + 56,
        },
        maxZoom: 12,
        duration: prefersReducedMotion() ? 0 : 1100,
        essential: true,
      },
    );
  }, [flyToBounds, status]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || status !== "ready") return;

    if (!pickMarker) {
      pickMarkerRef.current?.remove();
      pickMarkerRef.current = null;
      return;
    }

    if (!pickMarkerRef.current) {
      const el = document.createElement("div");
      el.className = "pick-marker";
      el.innerHTML = '<span class="pick-marker-dot"></span>';
      pickMarkerRef.current = new maplibregl.Marker({ element: el, anchor: "center" })
        .setLngLat([pickMarker.lng, pickMarker.lat])
        .addTo(map);
    } else {
      pickMarkerRef.current.setLngLat([pickMarker.lng, pickMarker.lat]);
    }
  }, [pickMarker, status]);

  return (
    <div className={`map-frame ${status === "ready" ? "is-ready" : ""}`}>
      <div
        ref={containerRef}
        className={className ?? "map-canvas"}
        role="region"
        aria-label={tLocation("filmLocationsMap")}
      />
      {status !== "ready" && (
        <div className="map-status" role="status" aria-live="polite">
          {status === "loading" ? (
            <>
              <span className="map-status-reel" aria-hidden />
              <span>{tChrome("loadingMap")}</span>
            </>
          ) : (
            <span>Map tiles could not load. Check your connection and refresh.</span>
          )}
        </div>
      )}
    </div>
  );
}
