"use client";

import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import ChromeMoreMenu from "@/components/ChromeMoreMenu";
import GuidedTour, { type TourStepId } from "@/components/GuidedTour";
import { IconCrosshair, IconList, IconMap, IconPlus, IconChevron } from "@/components/Icons";
import ThemeToggle from "@/components/ThemeToggle";
import LocationList from "@/components/LocationList";
import LocationPanel from "@/components/LocationPanel";
import MapLoadingStatus from "@/components/MapLoadingStatus";
import type { MapInsets } from "@/components/MapView";
import MapOfScenesLogo from "@/components/MapOfScenesLogo";
import SearchBox, {
  type CountryEntry,
  type PlaceEntry,
  type SearchPick,
} from "@/components/SearchBox";
import {
  boundsOf,
  filmKey,
  filterLocations,
  groupByFilm,
  groupByPlace,
  sortFilmGroups,
  sortPlaceGroups,
  type BrowseMode,
  type FilmGroup,
  type PlaceGroup,
} from "@/lib/catalog";
import {
  PAGE_SIZE,
  pageCount,
  pageSlice,
  rangeBounds,
  uniqueCountries,
  type SortOption,
  type ViewMode,
} from "@/lib/list-controls";
import type { MediaFilter } from "@/lib/media";
import { decodeCompact, type CompactPayload } from "@/lib/compact";
import type { FilmLocation, LocationKind, PublicUser } from "@/lib/types";

const MapView = dynamic(() => import("@/components/MapView"), {
  ssr: false,
  loading: () => <MapLoadingStatus />,
});

type Props = {
  user: PublicUser | null;
  /** Full record for a shared ?loc= link, rendered before the pins arrive. */
  initialLocation?: FilmLocation | null;
};

const EMPTY: FilmLocation[] = [];

/** Loads every pin in the compact format once, after the page has opened. */
function useMapPoints() {
  const [state, setState] = useState<{ locations: FilmLocation[]; status: "loading" | "ready" | "error" }>(
    { locations: EMPTY, status: "loading" },
  );
  useEffect(() => {
    let cancelled = false;
    fetch("/api/map/points")
      .then((res) => {
        if (!res.ok) throw new Error(String(res.status));
        return res.json() as Promise<CompactPayload>;
      })
      .then((payload) => {
        if (!cancelled) setState({ locations: decodeCompact(payload), status: "ready" });
      })
      .catch(() => {
        if (!cancelled) setState({ locations: EMPTY, status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return state;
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

type Bounds = { west: number; south: number; east: number; north: number };

function subscribeResize(callback: () => void) {
  window.addEventListener("resize", callback);
  return () => window.removeEventListener("resize", callback);
}

function useViewport() {
  const width = useSyncExternalStore(subscribeResize, () => window.innerWidth, () => 1280);
  const height = useSyncExternalStore(subscribeResize, () => window.innerHeight, () => 800);
  return { width, height };
}

/** Bounds that ignore far-flung outliers (overseas territories, bad geocodes). */
function robustBounds(locations: FilmLocation[]): Bounds | null {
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

  const { locations, status: pointsStatus } = useMapPoints();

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

  useEffect(() => {
    const id = window.setTimeout(() => setTourOpen(true), 700);
    return () => window.clearTimeout(id);
  }, []);

  const deferredQuery = useDeferredValue(query);
  const { width, height } = useViewport();
  const isMobile = width < 768;

  const handleTourStep = useCallback(
    (stepId: TourStepId) => {
      if (stepId === "browse" && isMobile) {
        setListOpen(true);
      }
    },
    [isMobile],
  );

  // ---- Static indexes (computed once per dataset) -------------------------
  const countries = useMemo(() => uniqueCountries(locations), [locations]);
  const allFilmGroups = useMemo(() => groupByFilm(locations), [locations]);
  const filmGroupByKey = useMemo(
    () => new Map(allFilmGroups.map((g) => [g.key, g])),
    [allFilmGroups],
  );
  const countryEntries: CountryEntry[] = useMemo(() => {
    const counts = new Map<string, number>();
    for (const loc of locations) {
      if (loc.country) counts.set(loc.country, (counts.get(loc.country) ?? 0) + 1);
    }
    return [...counts].map(([country, count]) => ({ country, count }));
  }, [locations]);
  const placeEntries: PlaceEntry[] = useMemo(() => {
    const byName = new Map<string, PlaceEntry>();
    for (const loc of locations) {
      const key = `${loc.name.trim().toLowerCase()}|${loc.country.trim().toLowerCase()}`;
      const entry = byName.get(key);
      if (entry) entry.locations.push(loc);
      else byName.set(key, { key, name: loc.name, country: loc.country, locations: [loc] });
    }
    return [...byName.values()];
  }, [locations]);
  const yearBounds = useMemo<[number, number]>(() => {
    let min = Infinity;
    let max = -Infinity;
    for (const loc of locations) {
      if (loc.year == null) continue;
      min = Math.min(min, loc.year);
      max = Math.max(max, loc.year);
    }
    if (!Number.isFinite(min)) return [1900, new Date().getFullYear()];
    return [Math.floor(min / 10) * 10, max];
  }, [locations]);

  // ---- Filtering ----------------------------------------------------------
  const kindAgnostic = useMemo(
    () =>
      filterLocations(locations, {
        query: deferredQuery,
        kindFilter: "all",
        countryFilter,
        mediaFilter,
        yearRange,
      }),
    [locations, deferredQuery, countryFilter, mediaFilter, yearRange],
  );

  const kindCounts = useMemo(() => {
    let movie = 0;
    for (const loc of kindAgnostic) if (loc.kind === "movie") movie += 1;
    return { all: kindAgnostic.length, movie, series: kindAgnostic.length - movie };
  }, [kindAgnostic]);

  const filteredLocations = useMemo(
    () =>
      kindFilter === "all" ? kindAgnostic : kindAgnostic.filter((l) => l.kind === kindFilter),
    [kindAgnostic, kindFilter],
  );

  const yearHistogram = useMemo(() => {
    const yearless = filterLocations(locations, {
      query: deferredQuery,
      kindFilter,
      countryFilter,
      mediaFilter,
      yearRange: null,
    });
    const hist = new Map<number, number>();
    for (const loc of yearless) {
      if (loc.year == null) continue;
      const decade = Math.floor(loc.year / 10) * 10;
      hist.set(decade, (hist.get(decade) ?? 0) + 1);
    }
    return hist;
  }, [locations, deferredQuery, kindFilter, countryFilter, mediaFilter]);

  const filmGroupsAll = useMemo(
    () => (browseMode === "films" ? sortFilmGroups(groupByFilm(filteredLocations), sort) : []),
    [filteredLocations, sort, browseMode],
  );
  const placeGroupsAll = useMemo(
    () => (browseMode === "places" ? sortPlaceGroups(groupByPlace(filteredLocations), sort) : []),
    [filteredLocations, sort, browseMode],
  );

  const groupsTotal = browseMode === "films" ? filmGroupsAll.length : placeGroupsAll.length;
  const totalPages = pageCount(groupsTotal, PAGE_SIZE);
  const safePage = Math.min(page, totalPages);
  const filmGroups = useMemo(() => pageSlice(filmGroupsAll, safePage, PAGE_SIZE), [filmGroupsAll, safePage]);
  const placeGroups = useMemo(() => pageSlice(placeGroupsAll, safePage, PAGE_SIZE), [placeGroupsAll, safePage]);

  const { start, end } = rangeBounds(groupsTotal, safePage, PAGE_SIZE);
  const showing = groupsTotal === 0
    ? tList("zeroLocations")
    : tList("showingRange", { start, end, total: groupsTotal });

  // ---- Selection ----------------------------------------------------------
  const selectedFilm = selectedFilmKey ? filmGroupByKey.get(selectedFilmKey) ?? null : null;
  const selectedPlace = selectedPlaceKey
    ? adhocPlace?.key === selectedPlaceKey
      ? adhocPlace
      : placeGroupsAll.find((g) => g.key === selectedPlaceKey) ?? null
    : null;
  const locationById = useMemo(() => new Map(locations.map((l) => [l.id, l])), [locations]);
  const selectedDetail = useLocationDetail(selectedLocationId, initialLocation);
  const selectedLite = selectedLocationId ? locationById.get(selectedLocationId) ?? null : null;
  const selectedLocation = selectedDetail ?? selectedLite;
  const related = selectedLocation
    ? filmGroupByKey.get(filmKey(selectedLocation))?.locations ?? []
    : [];

  const selectedLocations = useMemo(() => {
    if (selectedLocation) return [selectedLocation];
    if (selectedFilm) return selectedFilm.locations;
    if (selectedPlace) return selectedPlace.locations;
    return [];
  }, [selectedLocation, selectedFilm, selectedPlace]);
  const selectedIds = useMemo(() => selectedLocations.map((l) => l.id), [selectedLocations]);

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

  // Keep ?loc= in the address bar so a selected spot can be shared.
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

  // ---- Handlers -----------------------------------------------------------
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
      browseMode === "films" ? filmGroupsAll : placeGroupsAll;
    const group = groups.find((g) => g.locations.some((l) => l.id === location.id));
    if (group) setExpandedKey(group.key);
  };

  const handleSearchPick = (pick: SearchPick) => {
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
      const bounds = robustBounds(locations.filter((l) => l.country === pick.country));
      if (bounds) {
        setFlyTo(null);
        setFlyBounds(bounds);
      }
    }
  };

  const handleNearMe = () => {
    if (!navigator.geolocation) {
      setToast(tChrome("toastUnavailable"));
      return;
    }
    setToast(tChrome("toastFinding"));
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setToast(null);
        setFlyBounds(null);
        setFlyTo({
          id: "near-me",
          name: "Near me",
          title: "Near me",
          kind: "movie",
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          country: "",
          summary: "",
          imageUrl: "",
          status: "published",
        });
      },
      () => setToast(tChrome("toastDenied")),
      { timeout: 10000 },
    );
  };

  const handleClosePanel = useCallback(() => {
    setSelectedLocationId(null);
    setSelectedFilmKey(null);
    setSelectedPlaceKey(null);
  }, []);

  const flyZoom = selectedPlaceKey ? 10.5 : flyTo?.id === "near-me" ? 8 : 9.5;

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
            titles={allFilmGroups}
            places={placeEntries}
            countries={countryEntries}
            matchCount={filteredLocations.length}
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
        <MapView
          locations={filteredLocations}
          selectedIds={selectedIds}
          selectedLocations={selectedLocations}
          onSelect={handleMapSelect}
          flyToLocation={flyTo}
          flyToBounds={flyBounds}
          flyZoom={flyZoom}
          insets={insets}
        />
        <div className="map-vignette" aria-hidden />
        {pointsStatus !== "ready" && (
          <div className="toast" role="status">
            {pointsStatus === "loading" ? tChrome("loadingPins") : tChrome("loadingPinsFailed")}
          </div>
        )}

        <div className="map-legend" aria-label={tChrome("legend")}>
          <span>
            <span className="kind-dot kind-movie" aria-hidden /> {tList("kindFilm")}
          </span>
          <span>
            <span className="kind-dot kind-series" aria-hidden /> {tList("kindSeries")}
          </span>
          <span className="map-legend-count">{filteredLocations.length.toLocaleString()} on map</span>
        </div>

        {filteredLocations.length === 0 && (
          <div className="map-empty" role="status">
            <p className="map-empty-title">{tChrome("emptyInFrameTitle")}</p>
            <p>{tChrome("emptyInFrameBody")}</p>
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
            locationTotal={filteredLocations.length}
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
                : `${tList("viewList")} · ${filteredLocations.length.toLocaleString()}`}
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
        onClose={() => setTourOpen(false)}
        onStepChange={handleTourStep}
      />
    </div>
  );
}
