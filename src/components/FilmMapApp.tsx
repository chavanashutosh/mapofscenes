"use client";

import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import ChromeMoreMenu from "@/components/ChromeMoreMenu";
import type { TourStepId } from "@/components/GuidedTour";
import { IconCrosshair, IconList, IconMap, IconPlus, IconChevron } from "@/components/Icons";
import ThemeToggle from "@/components/ThemeToggle";
import MapLoadingStatus from "@/components/MapLoadingStatus";
import type { MapFeatureCollection, MapInsets } from "@/components/MapView";
import MapOfScenesLogo from "@/components/MapOfScenesLogo";
import SearchBox, {
  type CountryEntry,
  type PlaceEntry,
  type SearchPick,
} from "@/components/SearchBox";
import {
  boundsOf,
  filmKey,
  type BrowseMode,
  type FilmGroup,
  type PlaceGroup,
} from "@/lib/catalog";
import {
  PAGE_SIZE,
  pageCount,
  rangeBounds,
  type SortOption,
  type ViewMode,
} from "@/lib/list-controls";
import type { MediaFilter } from "@/lib/media";
import {
  DEFAULT_DESKTOP_VIEW,
  LAST_MAP_VIEW_KEY,
  LIST_ZOOM_MIN,
} from "@/lib/map-constants";
import type { FilmLocation, LocationKind, PublicUser } from "@/lib/types";

const MOBILE_RADIUS_KM = 50;
/** Above CLUSTER_ZOOM_THRESHOLD (11) so selection/near-me stay in points mode. */
const MOBILE_NEAR_ZOOM = 12;
const MOBILE_POINTS_ZOOM = 12;
const TOUR_SEEN_KEY = "mapofscenes-tour-seen";

type ListStatus = "idle" | "loading" | "ready" | "error";
type ListIdleReason = "zoom" | null;

const MapView = dynamic(() => import("@/components/MapView"), {
  ssr: false,
  loading: () => <MapLoadingStatus />,
});

const LocationList = dynamic(() => import("@/components/LocationList"), {
  ssr: false,
});

const LocationPanel = dynamic(() => import("@/components/LocationPanel"), {
  ssr: false,
});

const GuidedTour = dynamic(() => import("@/components/GuidedTour"), {
  ssr: false,
});

type Props = {
  user: PublicUser | null;
  /** Full record for a shared ?loc= link, rendered before the pins arrive. */
  initialLocation?: FilmLocation | null;
};

type Bounds = { west: number; south: number; east: number; north: number };

type MetaState = {
  total: number;
  kindCounts: { all: number; movie: number; series: number };
  yearBounds: [number, number];
  countries: CountryEntry[];
  yearHistogram: Record<string, number>;
};

const EMPTY_META: MetaState = {
  total: 0,
  kindCounts: { all: 0, movie: 0, series: 0 },
  yearBounds: [1900, new Date().getFullYear()],
  countries: [],
  yearHistogram: {},
};

function subscribeResize(callback: () => void) {
  window.addEventListener("resize", callback);
  return () => window.removeEventListener("resize", callback);
}

function useViewport() {
  // Server snapshot -1 = unknown; treat as mobile so phones don't flash desktop chrome.
  const width = useSyncExternalStore(subscribeResize, () => window.innerWidth, () => -1);
  const height = useSyncExternalStore(subscribeResize, () => window.innerHeight, () => 800);
  return { width, height };
}

function appendRadiusParams(
  params: URLSearchParams,
  origin: { lat: number; lng: number } | null,
) {
  if (!origin) return;
  params.set("lat", String(origin.lat));
  params.set("lng", String(origin.lng));
  params.set("radiusKm", String(MOBILE_RADIUS_KM));
}

function filtersToParams(opts: {
  query: string;
  kindFilter: "all" | LocationKind;
  countryFilter: string;
  mediaFilter: MediaFilter;
  yearRange: [number, number] | null;
}) {
  const params = new URLSearchParams();
  if (opts.query.trim()) params.set("q", opts.query.trim());
  if (opts.kindFilter !== "all") params.set("kind", opts.kindFilter);
  if (opts.countryFilter !== "all") params.set("country", opts.countryFilter);
  if (opts.mediaFilter !== "all") params.set("media", opts.mediaFilter);
  if (opts.yearRange) {
    params.set("yearMin", String(opts.yearRange[0]));
    params.set("yearMax", String(opts.yearRange[1]));
  }
  return params.toString();
}

function featuresToLocations(fc: MapFeatureCollection | null): FilmLocation[] {
  if (!fc) return [];
  const out: FilmLocation[] = [];
  for (const feature of fc.features) {
    const props = feature.properties as Record<string, unknown> | null;
    if (!props || props.cluster || feature.geometry.type !== "Point") continue;
    const [lng, lat] = feature.geometry.coordinates as [number, number];
    out.push({
      id: String(props.id),
      name: String(props.name ?? ""),
      title: String(props.title ?? ""),
      kind: props.kind === "series" ? "series" : "movie",
      year: Number(props.year) || undefined,
      lat,
      lng,
      country: String(props.country ?? ""),
      summary: "",
      imageUrl: "",
      status: "published",
    });
  }
  return out;
}

/** Summary, credits and links for the open pin, fetched on demand. */
function useLocationDetail(id: string | null, initial: FilmLocation | null) {
  const [details, setDetails] = useState<Record<string, FilmLocation>>(() =>
    initial ? { [initial.id]: initial } : {},
  );
  useEffect(() => {
    if (!id || details[id]) return;
    let cancelled = false;
    fetch(`/api/map/location/${encodeURIComponent(id)}`)
      .then((res) => (res.ok ? (res.json() as Promise<FilmLocation>) : null))
      .then((full) => {
        if (!cancelled && full) setDetails((prev) => ({ ...prev, [full.id]: full }));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [id, details]);
  return id ? details[id] ?? null : null;
}

function robustBounds(locations: FilmLocation[]): Bounds | null {
  if (locations.length === 0) return null;
  if (locations.length < 8) return boundsOf(locations);
  const lats = locations.map((l) => l.lat).sort((a, b) => a - b);
  const lngs = locations.map((l) => l.lng).sort((a, b) => a - b);
  const lo = Math.floor(locations.length * 0.05);
  const hi = Math.ceil(locations.length * 0.95) - 1;
  return { south: lats[lo], north: lats[hi], west: lngs[lo], east: lngs[hi] };
}

export default function FilmMapApp({ user, initialLocation = null }: Props) {
  const tChrome = useTranslations("Chrome");
  const tList = useTranslations("List");
  const tLocation = useTranslations("Location");

  const [browseMode, setBrowseMode] = useState<BrowseMode>("films");
  const [query, setQuery] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | LocationKind>("all");
  const [countryFilter, setCountryFilter] = useState("all");
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>("all");
  const [yearRange, setYearRange] = useState<[number, number] | null>(null);
  const [sort, setSort] = useState<SortOption>("title-asc");
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [page, setPage] = useState(1);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [selectedFilmKey, setSelectedFilmKey] = useState<string | null>(null);
  const [selectedPlaceKey, setSelectedPlaceKey] = useState<string | null>(null);
  const [selectedLocationId, setSelectedLocationId] = useState<string | null>(
    initialLocation?.id ?? null,
  );
  const [flyTo, setFlyTo] = useState<FilmLocation | null>(initialLocation);
  const [flyBounds, setFlyBounds] = useState<Bounds | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [sidebarHidden, setSidebarHidden] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [adhocPlace, setAdhocPlace] = useState<PlaceGroup | null>(null);
  const [tourOpen, setTourOpen] = useState(false);
  const [userOrigin, setUserOrigin] = useState<{ lat: number; lng: number } | null>(null);
  const [geoStatus, setGeoStatus] = useState<"idle" | "pending" | "ready" | "denied">("idle");

  const [mapView, setMapView] = useState<{ bounds: Bounds; zoom: number } | null>(null);
  const [featureCollection, setFeatureCollection] = useState<MapFeatureCollection | null>(null);
  const [pointsStatus, setPointsStatus] = useState<"loading" | "ready" | "error">("loading");
  const [mapPointCount, setMapPointCount] = useState(0);
  const [meta, setMeta] = useState<MetaState>(EMPTY_META);
  const [filmGroups, setFilmGroups] = useState<FilmGroup[]>([]);
  const [placeGroups, setPlaceGroups] = useState<PlaceGroup[]>([]);
  const [groupsTotal, setGroupsTotal] = useState(0);
  const [listStatus, setListStatus] = useState<ListStatus>("idle");
  const [listIdleReason, setListIdleReason] = useState<ListIdleReason>(null);
  const [refineMetaLoaded, setRefineMetaLoaded] = useState(false);
  const [searchPlaces, setSearchPlaces] = useState<PlaceEntry[]>([]);
  const [searchCountries, setSearchCountries] = useState<CountryEntry[]>([]);

  const deferredQuery = useDeferredValue(query);
  const { width, height } = useViewport();
  const hydrated = width >= 0;
  const isMobile = !hydrated || width < 768;
  const fetchSeq = useRef(0);
  const listSeq = useRef(0);
  const firstPointsFetch = useRef(true);
  const firstListFetch = useRef(true);
  const geoRequested = useRef(false);

  useEffect(() => {
    try {
      if (localStorage.getItem(TOUR_SEEN_KEY)) return;
    } catch {
      /* ignore */
    }
    if (pointsStatus !== "ready") return;
    const id = window.setTimeout(() => setTourOpen(true), 3000);
    return () => window.clearTimeout(id);
  }, [pointsStatus]);

  // Warm the MapLibre style cache before the map chunk mounts (light is default).
  useEffect(() => {
    const theme =
      document.documentElement.getAttribute("data-theme") === "dark"
        ? "dark"
        : "light";
    void import("@/lib/map-style").then((m) => {
      void m.loadCinematicStyle(theme);
      if (theme !== "light") void m.loadCinematicStyle("light");
    });
  }, []);

  const closeTour = useCallback(() => {
    setTourOpen(false);
    try {
      localStorage.setItem(TOUR_SEEN_KEY, "1");
    } catch {
      /* ignore */
    }
  }, []);

  // Mobile: request GPS once and anchor the map to a 50 km radius.
  useEffect(() => {
    if (!hydrated || !isMobile || geoRequested.current) return;
    geoRequested.current = true;
    const start = window.setTimeout(() => {
      if (!navigator.geolocation) {
        setGeoStatus("denied");
        setToast(tChrome("toastUnavailable"));
        return;
      }
      setGeoStatus("pending");
      setToast(tChrome("toastFinding"));
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const origin = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          setUserOrigin(origin);
          setGeoStatus("ready");
          setToast(null);
          setFlyBounds(null);
          setFlyTo({
            id: "near-me", name: "Near me", title: "Near me", kind: "movie",
            lat: origin.lat, lng: origin.lng, country: "", summary: "", imageUrl: "", status: "published",
          });
        },
        () => {
          setGeoStatus("denied");
          setUserOrigin(null);
          setFeatureCollection({ type: "FeatureCollection", features: [] });
          setMapPointCount(0);
          setPointsStatus("ready");
          setToast(tChrome("toastDenied"));
        },
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 60_000 },
      );
    }, 0);
    return () => window.clearTimeout(start);
  }, [hydrated, isMobile, tChrome]);

  const filterParams = useMemo(
    () =>
      filtersToParams({
        query: deferredQuery,
        kindFilter,
        countryFilter,
        mediaFilter,
        yearRange,
      }),
    [deferredQuery, kindFilter, countryFilter, mediaFilter, yearRange],
  );

  useEffect(() => {
    setRefineMetaLoaded(false);
  }, [filterParams]);

  // Meta (countries, year bounds, kind counts) — filter-aware; radius-scoped on mobile.
  useEffect(() => {
    if (isMobile && (geoStatus === "pending" || geoStatus === "idle")) return;
    if (isMobile && geoStatus === "denied") return;
    if (isMobile && geoStatus === "ready" && !userOrigin) return;

    const controller = new AbortController();
    const params = new URLSearchParams(filterParams);
    // kind counts should be kind-agnostic for the chips
    params.delete("kind");
    if (isMobile && userOrigin) {
      appendRadiusParams(params, userOrigin);
    }
    params.set("lite", "1");
    fetch(`/api/map/meta?${params}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        const total = data.total ?? 0;
        const kindCounts = data.kindCounts ?? EMPTY_META.kindCounts;
        const yearBounds = (data.yearBounds ?? EMPTY_META.yearBounds) as [number, number];
        setMeta((prev) => {
          if (
            prev.total === total &&
            prev.kindCounts.all === kindCounts.all &&
            prev.kindCounts.movie === kindCounts.movie &&
            prev.kindCounts.series === kindCounts.series &&
            prev.yearBounds[0] === yearBounds[0] &&
            prev.yearBounds[1] === yearBounds[1]
          ) {
            return prev;
          }
          return {
            total,
            kindCounts,
            yearBounds,
            countries: data.countries ?? [],
            yearHistogram: data.yearHistogram ?? {},
          };
        });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [filterParams, isMobile, geoStatus, userOrigin]);

  // Full meta (countries + histogram) when user opens Refine.
  const loadRefineMeta = useCallback(() => {
    if (refineMetaLoaded) return;
    setRefineMetaLoaded(true);
    const params = new URLSearchParams(filterParams);
    params.delete("kind");
    if (isMobile && userOrigin) appendRadiusParams(params, userOrigin);
    params.set("full", "1");
    fetch(`/api/map/meta?${params}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        setMeta((prev) => ({
          ...prev,
          countries: data.countries ?? prev.countries,
          yearHistogram: data.yearHistogram ?? prev.yearHistogram,
        }));
      })
      .catch(() => {});
  }, [filterParams, isMobile, userOrigin, refineMetaLoaded]);

  // Viewport pins. Independent of sidebar page/sort so those changes do not cancel this request.
  useEffect(() => {
    if (isMobile) {
      if (geoStatus === "pending" || geoStatus === "idle") return;
      if (geoStatus === "denied" || !userOrigin) return;
    } else if (!mapView) {
      return;
    }

    const seq = ++fetchSeq.current;
    const controller = new AbortController();
    const params = new URLSearchParams(filterParams);
    if (isMobile && userOrigin) {
      appendRadiusParams(params, userOrigin);
      params.set("zoom", String(MOBILE_POINTS_ZOOM));
    } else if (mapView) {
      const { west, south, east, north } = mapView.bounds;
      params.set("bbox", `${west},${south},${east},${north}`);
      params.set("zoom", String(mapView.zoom));
    }

    const debounceMs = isMobile || firstPointsFetch.current ? 0 : 150;

    const timer = window.setTimeout(() => {
      firstPointsFetch.current = false;
      setPointsStatus("loading");
      fetch(`/api/map/points?${params}`, { signal: controller.signal })
        .then((res) => {
          if (!res.ok) throw new Error(String(res.status));
          return res.json();
        })
        .then((points) => {
          if (seq !== fetchSeq.current) return;
          setFeatureCollection({
            type: "FeatureCollection",
            features: points.features ?? [],
          });
          setMapPointCount(Number(points.count ?? 0));
          setPointsStatus("ready");
        })
        .catch((err) => {
          if (err?.name === "AbortError") return;
          if (seq !== fetchSeq.current) return;
          setPointsStatus("error");
        });
    }, debounceMs);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [filterParams, isMobile, geoStatus, userOrigin, mapView]);

  // Sidebar titles/places. Skipped when zoomed out, and never blocks pins.
  useEffect(() => {
    if (isMobile) {
      if (geoStatus === "pending" || geoStatus === "idle") return;
      if (geoStatus === "denied" || !userOrigin) return;
    } else if (!mapView) {
      return;
    }

    const wantsList = !isMobile || listOpen;
    const q = deferredQuery.trim();
    if (!isMobile && mapView && mapView.zoom < LIST_ZOOM_MIN && !q) {
      setListStatus("idle");
      setListIdleReason("zoom");
      setFilmGroups([]);
      setPlaceGroups([]);
      setGroupsTotal(0);
      return;
    }
    if (!wantsList) return;

    setListIdleReason(null);
    setListStatus("loading");

    const seq = ++listSeq.current;
    const controller = new AbortController();
    const params = new URLSearchParams(filterParams);
    params.set("browse", browseMode);
    params.set("sort", sort);
    params.set("page", String(page));
    if (isMobile && userOrigin) {
      appendRadiusParams(params, userOrigin);
    } else if (mapView) {
      const { west, south, east, north } = mapView.bounds;
      params.set("bbox", `${west},${south},${east},${north}`);
    }

    const debounceMs = isMobile || firstListFetch.current ? 0 : 150;

    const timer = window.setTimeout(() => {
      firstListFetch.current = false;
      fetch(`/api/map/list?${params}`, { signal: controller.signal })
        .then((res) => {
          if (!res.ok) throw new Error(String(res.status));
          return res.json();
        })
        .then((list) => {
          if (seq !== listSeq.current) return;
          setGroupsTotal(Number(list.total ?? 0));
          if (browseMode === "films") {
            setFilmGroups(
              (list.groups ?? []).map((g: FilmGroup) => ({
                ...g,
                kind: (g.kind === "series" ? "series" : "movie") as LocationKind,
              })),
            );
            setPlaceGroups([]);
          } else {
            setPlaceGroups(list.groups ?? []);
            setFilmGroups([]);
          }
          setListStatus("ready");
        })
        .catch((err) => {
          if (err?.name === "AbortError") return;
          if (seq !== listSeq.current) return;
          setListStatus("error");
        });
    }, debounceMs);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    filterParams,
    browseMode,
    sort,
    page,
    isMobile,
    listOpen,
    geoStatus,
    userOrigin,
    mapView,
    deferredQuery,
  ]);

  // Search suggestions for places/countries
  useEffect(() => {
    const q = deferredQuery.trim();
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      if (q.length < 1) {
        setSearchPlaces([]);
        setSearchCountries([]);
        return;
      }
      fetch(`/api/map/search?q=${encodeURIComponent(q)}`, { signal: controller.signal })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!data) return;
          setSearchPlaces(data.places ?? []);
          setSearchCountries(
            (data.countries ?? []).map((c: CountryEntry & { bounds?: Bounds }) => ({
              country: c.country,
              count: c.count,
            })),
          );
        })
        .catch(() => {});
    }, q.length < 1 ? 0 : 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [deferredQuery]);

  const viewportLocations = useMemo(
    () => featuresToLocations(featureCollection),
    [featureCollection],
  );

  const countries = useMemo(
    () => meta.countries.map((c) => c.country),
    [meta.countries],
  );
  const yearBounds = meta.yearBounds;
  const kindCounts = meta.kindCounts;
  const yearHistogram = useMemo(() => {
    const hist = new Map<number, number>();
    for (const [k, v] of Object.entries(meta.yearHistogram)) {
      hist.set(Number(k), Number(v));
    }
    return hist;
  }, [meta.yearHistogram]);

  const totalPages = pageCount(groupsTotal, PAGE_SIZE);
  const safePage = Math.min(page, totalPages);
  const { start, end } = rangeBounds(groupsTotal, safePage, PAGE_SIZE);
  const showing =
    groupsTotal === 0
      ? tList("zeroLocations")
      : tList("showingRange", { start, end, total: groupsTotal });

  const selectedFilm =
    selectedFilmKey
      ? filmGroups.find((g) => g.key === selectedFilmKey) ?? null
      : null;
  const selectedPlace = selectedPlaceKey
    ? adhocPlace?.key === selectedPlaceKey
      ? adhocPlace
      : placeGroups.find((g) => g.key === selectedPlaceKey) ?? null
    : null;

  const selectedDetail = useLocationDetail(selectedLocationId, initialLocation);
  const selectedLite = selectedLocationId
    ? viewportLocations.find((l) => l.id === selectedLocationId) ??
      filmGroups.flatMap((g) => g.locations).find((l) => l.id === selectedLocationId) ??
      placeGroups.flatMap((g) => g.locations).find((l) => l.id === selectedLocationId) ??
      null
    : null;
  const selectedLocation = selectedDetail ?? selectedLite;
  const related = selectedLocation
    ? filmGroups.find((g) => g.locations.some((l) => l.id === selectedLocation.id))
        ?.locations ??
      (selectedFilm?.locations.some((l) => l.id === selectedLocation.id)
        ? selectedFilm.locations
        : [selectedLocation])
    : [];

  const selectedLocations = useMemo(() => {
    if (selectedLocation) return [selectedLocation];
    if (selectedFilm) return selectedFilm.locations;
    if (selectedPlace) return selectedPlace.locations;
    return [];
  }, [selectedLocation, selectedFilm, selectedPlace]);
  const selectedIds = useMemo(
    () => selectedLocations.map((l) => l.id),
    [selectedLocations],
  );

  const panelOpen = Boolean(selectedLocation || selectedFilm || selectedPlace);
  const sidebarVisible = !isMobile && !sidebarHidden;

  const insets: MapInsets = useMemo(() => {
    if (isMobile) {
      return { top: 132, right: 0, bottom: panelOpen ? Math.round(height * 0.55) : 72, left: 0 };
    }
    const sidebarW = width < 1100 ? 352 : 392;
    const panelW = width < 1100 ? 380 : 420;
    return {
      top: 84,
      right: panelOpen ? panelW + 24 : 0,
      bottom: 24,
      left: sidebarVisible ? sidebarW + 24 : 0,
    };
  }, [isMobile, panelOpen, sidebarVisible, width, height]);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (selectedLocationId) url.searchParams.set("loc", selectedLocationId);
    else url.searchParams.delete("loc");
    if (url.href !== window.location.href) window.history.replaceState(null, "", url);
  }, [selectedLocationId]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const handleTourStep = useCallback(
    (stepId: TourStepId) => {
      if (stepId === "browse" && isMobile) setListOpen(true);
    },
    [isMobile],
  );

  const resetPage = () => setPage(1);

  const handleBrowseModeChange = (value: BrowseMode) => {
    setBrowseMode(value);
    setExpandedKey(null);
    setSelectedFilmKey(null);
    setSelectedPlaceKey(null);
    setSelectedLocationId(null);
    setFlyBounds(null);
    setPage(1);
  };

  const handleQueryChange = (value: string) => {
    setQuery(value);
    resetPage();
  };
  const handleKindChange = (value: "all" | LocationKind) => {
    setKindFilter(value);
    resetPage();
  };
  const handleCountryChange = (value: string) => {
    setCountryFilter(value);
    resetPage();
  };
  const handleMediaChange = (value: MediaFilter) => {
    setMediaFilter(value);
    resetPage();
  };
  const handleSortChange = (value: SortOption) => {
    setSort(value);
    resetPage();
  };
  const handleYearRangeChange = (value: [number, number]) => {
    const full = value[0] <= yearBounds[0] && value[1] >= yearBounds[1];
    setYearRange(full ? null : value);
    resetPage();
  };

  const handleClearFilters = () => {
    setQuery("");
    setKindFilter("all");
    setCountryFilter("all");
    setMediaFilter("all");
    setYearRange(null);
    setSort("title-asc");
    setViewMode("list");
    setPage(1);
  };

  const handleToggleExpand = (key: string) => {
    setExpandedKey((prev) => (prev === key ? null : key));
  };

  const handleSelectFilm = (group: FilmGroup) => {
    setSelectedFilmKey(group.key);
    setSelectedPlaceKey(null);
    setSelectedLocationId(null);
    setExpandedKey(group.key);
    setListOpen(false);
    const bounds = boundsOf(group.locations);
    if (group.locations.length === 1) {
      setFlyBounds(null);
      setFlyTo(group.locations[0]);
    } else if (bounds) {
      setFlyTo(null);
      setFlyBounds(bounds);
    }
  };

  const handleSelectPlace = (group: PlaceGroup) => {
    setSelectedPlaceKey(group.key);
    setSelectedFilmKey(null);
    setSelectedLocationId(null);
    setExpandedKey(group.key);
    setListOpen(false);
    setFlyBounds(null);
    setFlyTo({
      id: `place-${group.key}`,
      name: group.name,
      title: group.name,
      kind: "movie",
      lat: group.lat,
      lng: group.lng,
      country: group.country,
      summary: "",
      imageUrl: group.imageUrl,
      status: "published",
    });
  };

  const handleSelectLocation = (location: FilmLocation) => {
    setSelectedLocationId(location.id);
    setSelectedFilmKey(null);
    setSelectedPlaceKey(null);
    setFlyBounds(null);
    setFlyTo(location);
    setListOpen(false);
  };

  const handleMapSelect = (location: FilmLocation) => {
    handleSelectLocation(location);
    const groups: { key: string; locations: FilmLocation[] }[] =
      browseMode === "films" ? filmGroups : placeGroups;
    const group = groups.find((g) => g.locations.some((l) => l.id === location.id));
    if (group) setExpandedKey(group.key);
  };

  const handleSearchPick = (pick: SearchPick) => {
    if (pick.type === "catalogue" || pick.type === "ai") return;
    if (pick.type === "title") {
      setQuery("");
      resetPage();
      handleSelectFilm(pick.group);
    } else if (pick.type === "place") {
      setQuery("");
      resetPage();
      const locs = pick.place.locations;
      if (locs.length === 1) {
        handleSelectLocation(locs[0]);
        return;
      }
      const seen = new Set<string>();
      const unique = locs.filter((l) => {
        const k = filmKey(l);
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
      const first = unique.find((l) => l.imageUrl?.trim()) ?? unique[0];
      const group: PlaceGroup = {
        key: `search-${pick.place.key}`,
        name: pick.place.name,
        country: pick.place.country,
        lat: first.lat,
        lng: first.lng,
        imageUrl: first.imageUrl,
        posterUrl: unique.find((l) => l.posterUrl?.trim())?.posterUrl,
        locations: unique,
      };
      setAdhocPlace(group);
      setSelectedPlaceKey(group.key);
      setSelectedFilmKey(null);
      setSelectedLocationId(null);
      setListOpen(false);
      const bounds = robustBounds(unique);
      const tight =
        bounds && bounds.east - bounds.west < 0.05 && bounds.north - bounds.south < 0.05;
      if (!bounds || tight) {
        setFlyBounds(null);
        setFlyTo({ ...first, id: `place-${group.key}` });
      } else {
        setFlyTo(null);
        setFlyBounds(bounds);
      }
    } else {
      setQuery("");
      setCountryFilter(pick.country);
      resetPage();
      handleClosePanel();
      fetch(`/api/map/search?q=${encodeURIComponent(pick.country)}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          const hit = (data?.countries ?? []).find(
            (c: { country: string; bounds?: Bounds }) => c.country === pick.country,
          );
          if (hit?.bounds) {
            setFlyTo(null);
            setFlyBounds(hit.bounds);
          }
        })
        .catch(() => {});
    }
  };

  const handleNearMe = () => {
    if (!navigator.geolocation) {
      setToast(tChrome("toastUnavailable"));
      if (isMobile) setGeoStatus("denied");
      return;
    }
    setToast(tChrome("toastFinding"));
    if (isMobile) setGeoStatus("pending");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const origin = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setToast(null);
        setUserOrigin(origin);
        if (isMobile) setGeoStatus("ready");
        setFlyBounds(null);
        setFlyTo({
          id: "near-me",
          name: "Near me",
          title: "Near me",
          kind: "movie",
          lat: origin.lat,
          lng: origin.lng,
          country: "",
          summary: "",
          imageUrl: "",
          status: "published",
        });
      },
      () => {
        setToast(tChrome("toastDenied"));
        if (isMobile) {
          setGeoStatus("denied");
          setUserOrigin(null);
          setFeatureCollection({ type: "FeatureCollection", features: [] });
          setMapPointCount(0);
          setPointsStatus("ready");
        }
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60_000 },
    );
  };

  const handleClosePanel = useCallback(() => {
    setSelectedLocationId(null);
    setSelectedFilmKey(null);
    setSelectedPlaceKey(null);
  }, []);

  const flyZoom = isMobile ? MOBILE_NEAR_ZOOM : 9.5;
  const inViewScoped =
    !isMobile && mapView != null && mapView.zoom >= LIST_ZOOM_MIN;
  const locationTotal = inViewScoped
    ? mapPointCount
    : kindFilter === "all"
      ? kindCounts.all
      : kindCounts[kindFilter];
  const mapInitialView = useMemo(() => {
    if (isMobile && userOrigin) {
      return {
        center: [userOrigin.lng, userOrigin.lat] as [number, number],
        zoom: MOBILE_NEAR_ZOOM,
      };
    }
    if (!isMobile && typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem(LAST_MAP_VIEW_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as { center?: [number, number]; zoom?: number };
          const z = parsed.zoom;
          if (parsed.center?.length === 2 && z != null && Number.isFinite(z) && z >= LIST_ZOOM_MIN) {
            return {
              center: parsed.center,
              zoom: z,
            };
          }
        }
      } catch {
        /* ignore */
      }
      return DEFAULT_DESKTOP_VIEW;
    }
    return undefined;
  }, [isMobile, userOrigin]);
  const showNearbyDenied = isMobile && geoStatus === "denied";
  const showMap =
    !isMobile || geoStatus === "ready" || geoStatus === "denied";

  return (
    <div
      className={`app-shell ${panelOpen ? "panel-open" : ""} ${sidebarVisible ? "sidebar-visible" : "sidebar-hidden"}`}
    >
      <header className="map-chrome">
        <div className="brand-block">
          <MapOfScenesLogo />
        </div>
        <div className="chrome-search" data-tour="search">
          <SearchBox
            query={query}
            onQueryChange={handleQueryChange}
            onPick={handleSearchPick}
            titles={[]}
            places={searchPlaces}
            countries={searchCountries.length ? searchCountries : meta.countries}
            matchCount={locationTotal}
          />
        </div>
        <div className="chrome-actions" data-tour="near-contribute">
          <button type="button" className="ghost-btn icon-label desktop-only" onClick={handleNearMe}>
            <IconCrosshair size={16} />
            <span>{tChrome("nearMe")}</span>
          </button>
          {user?.role === "admin" && (
            <>
              <Link href="/admin" className="ghost-btn desktop-only">
                {tChrome("admin")}
              </Link>
              <Link href="/audit" className="ghost-btn desktop-only wide-only">
                {tChrome("audit")}
              </Link>
            </>
          )}
          <ThemeToggle icon />
          <ChromeMoreMenu
            user={user}
            onNearMe={handleNearMe}
            onStartTour={() => setTourOpen(true)}
          />
          <Link
            href={user ? "/contribute" : "/login?next=/contribute"}
            className="solid-btn icon-label"
          >
            <IconPlus size={16} />
            <span className="contribute-label">{tChrome("contribute")}</span>
          </Link>
        </div>
      </header>

      <div className={`map-stage ${listOpen ? "list-open" : ""}`} data-tour="map">
        {showMap ? (
          <MapView
            featureCollection={featureCollection}
            locations={viewportLocations}
            selectedIds={selectedIds}
            selectedLocations={selectedLocations}
            onSelect={handleMapSelect}
            onViewportChange={setMapView}
            flyToLocation={flyTo}
            flyToBounds={flyBounds}
            flyZoom={flyZoom}
            insets={insets}
            initialView={mapInitialView}
            liteVisuals={isMobile}
          />
        ) : (
          <MapLoadingStatus />
        )}
        <div className="map-vignette" aria-hidden />
        {isMobile && geoStatus === "pending" && (
          <div className="toast" role="status">
            {tChrome("toastFinding")}
          </div>
        )}
        {pointsStatus === "error" && (
          <div className="toast" role="status">
            {tChrome("loadingPinsFailed")}
          </div>
        )}

        <div className="map-legend" aria-label={tChrome("legend")}>
          <span>
            <span className="kind-dot kind-movie" aria-hidden /> {tList("kindFilm")}
          </span>
          <span>
            <span className="kind-dot kind-series" aria-hidden /> {tList("kindSeries")}
          </span>
          <span className="map-legend-count">
            {mapPointCount.toLocaleString()} in view · {locationTotal.toLocaleString()} total
          </span>
        </div>

        {showNearbyDenied && (
          <div className="map-empty" role="status">
            <p className="map-empty-title">{tChrome("emptyNearbyTitle")}</p>
            <p>{tChrome("emptyNearbyBody")}</p>
            <button type="button" className="solid-btn" onClick={handleNearMe}>
              {tChrome("enableLocation")}
            </button>
          </div>
        )}

        {!showNearbyDenied && pointsStatus === "ready" && mapPointCount === 0 && (
          <div className="map-empty" role="status">
            <p className="map-empty-title">{tChrome("emptyInFrameTitle")}</p>
            <p>
              {isMobile ? tChrome("emptyNearbyNoneBody") : tChrome("emptyInFrameBody")}
            </p>
            <button type="button" className="solid-btn" onClick={handleClearFilters}>
              {tList("clearFilters")}
            </button>
          </div>
        )}

        {listOpen && (
          <button
            type="button"
            className="sidebar-scrim"
            aria-label={tChrome("closeList")}
            onClick={() => setListOpen(false)}
          />
        )}

        <div
          id="locations-sidebar"
          className={`sidebar ${listOpen ? "is-open" : ""}`}
          aria-label={tChrome("browseLocations")}
          role="region"
          data-tour="browse"
        >
          <div className="sidebar-handle" aria-hidden />
          <LocationList
            browseMode={browseMode}
            filmGroups={filmGroups}
            placeGroups={placeGroups}
            expandedKey={expandedKey}
            selectedFilmKey={selectedFilmKey}
            selectedPlaceKey={selectedPlaceKey}
            selectedLocationId={selectedLocationId}
            query={query}
            kindFilter={kindFilter}
            kindCounts={kindCounts}
            countryFilter={countryFilter}
            mediaFilter={mediaFilter}
            countries={countries}
            sort={sort}
            viewMode={viewMode}
            yearBounds={yearBounds}
            yearRange={yearRange ?? yearBounds}
            yearHistogram={yearHistogram}
            page={safePage}
            totalPages={totalPages}
            groupsTotal={groupsTotal}
            locationTotal={locationTotal}
            inViewScoped={inViewScoped}
            listStatus={listStatus}
            listIdleReason={listIdleReason}
            showing={showing}
            onBrowseModeChange={handleBrowseModeChange}
            onKindChange={handleKindChange}
            onCountryChange={handleCountryChange}
            onMediaChange={handleMediaChange}
            onSortChange={handleSortChange}
            onViewModeChange={setViewMode}
            onYearRangeChange={handleYearRangeChange}
            onQueryChange={handleQueryChange}
            onClearFilters={handleClearFilters}
            onPageChange={setPage}
            onToggleExpand={handleToggleExpand}
            onSelectFilm={handleSelectFilm}
            onSelectPlace={handleSelectPlace}
            onSelectLocation={handleSelectLocation}
            onRefineOpen={loadRefineMeta}
          />
        </div>

        <button
          type="button"
          className="sidebar-toggle desktop-only"
          aria-controls="locations-sidebar"
          aria-expanded={!sidebarHidden}
          aria-label={sidebarHidden ? tChrome("showList") : tChrome("hideList")}
          onClick={() => setSidebarHidden((v) => !v)}
        >
          <IconChevron size={16} />
        </button>

        <div className="mobile-dock mobile-only">
          <button
            type="button"
            className="dock-btn"
            aria-expanded={listOpen}
            aria-controls="locations-sidebar"
            onClick={() => {
              setListOpen((open) => !open);
              if (!listOpen) handleClosePanel();
            }}
          >
            {listOpen ? <IconMap size={17} /> : <IconList size={17} />}
            <span>
              {listOpen
                ? tLocation("map")
                : `${tList("viewList")} · ${locationTotal.toLocaleString()}`}
            </span>
          </button>
          <button type="button" className="dock-btn dock-btn-icon" onClick={handleNearMe} aria-label={tChrome("nearMe")}>
            <IconCrosshair size={17} />
          </button>
        </div>

        <LocationPanel
          location={selectedLocation}
          filmGroup={!selectedLocation ? selectedFilm : null}
          placeGroup={!selectedLocation && !selectedFilm ? selectedPlace : null}
          related={related}
          onClose={handleClosePanel}
          onSelectLocation={handleSelectLocation}
        />

        {toast && (
          <div className="toast" role="status">
            {toast}
          </div>
        )}
      </div>

      <GuidedTour
        open={tourOpen}
        onClose={closeTour}
        onStepChange={handleTourStep}
      />
    </div>
  );
}
