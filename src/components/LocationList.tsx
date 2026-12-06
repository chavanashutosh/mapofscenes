"use client";

import { useState, type ReactNode } from "react";
import {
  IconChevron,
  IconFilm,
  IconGrid,
  IconList,
  IconPin,
  IconRows,
  IconSliders,
  IconTv,
} from "@/components/Icons";
import YearRange from "@/components/YearRange";
import {
  BROWSE_OPTIONS,
  type BrowseMode,
  type FilmGroup,
  type PlaceGroup,
} from "@/lib/catalog";
import {
  SORT_OPTIONS,
  VIEW_OPTIONS,
  type SortOption,
  type ViewMode,
} from "@/lib/list-controls";
import {
  MEDIA_FILTER_OPTIONS,
  mediaBadges,
  sizedImage,
  type MediaFilter,
} from "@/lib/media";
import type { FilmLocation, LocationKind } from "@/lib/types";

const VIEW_ICONS: Record<ViewMode, ReactNode> = {
  list: <IconList size={16} />,
  tiles: <IconGrid size={16} />,
  compact: <IconRows size={16} />,
};

type Props = {
  browseMode: BrowseMode;
  filmGroups: FilmGroup[];
  placeGroups: PlaceGroup[];
  expandedKey: string | null;
  selectedFilmKey: string | null;
  selectedPlaceKey: string | null;
  selectedLocationId: string | null;
  query: string;
  kindFilter: "all" | LocationKind;
  kindCounts: { all: number; movie: number; series: number };
  countryFilter: string;
  mediaFilter: MediaFilter;
  countries: string[];
  sort: SortOption;
  viewMode: ViewMode;
  yearBounds: [number, number];
  yearRange: [number, number];
  yearHistogram: Map<number, number>;
  page: number;
  totalPages: number;
  groupsTotal: number;
  locationTotal: number;
  showing: string;
  onBrowseModeChange: (value: BrowseMode) => void;
  onKindChange: (value: "all" | LocationKind) => void;
  onCountryChange: (value: string) => void;
  onMediaChange: (value: MediaFilter) => void;
  onSortChange: (value: SortOption) => void;
  onViewModeChange: (value: ViewMode) => void;
  onYearRangeChange: (value: [number, number]) => void;
  onQueryChange: (value: string) => void;
  onClearFilters: () => void;
  onPageChange: (page: number) => void;
  onToggleExpand: (key: string) => void;
  onSelectFilm: (group: FilmGroup) => void;
  onSelectPlace: (group: PlaceGroup) => void;
  onSelectLocation: (location: FilmLocation) => void;
};

function Thumb({
  src,
  poster,
  kind,
  label,
}: {
  src: string;
  poster?: boolean;
  kind?: LocationKind;
  label: string;
}) {
  const [failed, setFailed] = useState(false);
  const initials = label
    .replace(/^(the|a|an)\s+/i, "")
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] ?? "")
    .join("")
    .toUpperCase();
  return (
    <span
      className={`list-thumb ${poster ? "list-thumb-poster" : ""} ${kind ? `kind-${kind}` : ""}`}
      aria-hidden
    >
      {src && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={sizedImage(src, poster ? 120 : 200)}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="list-thumb-fallback">{initials || "•"}</span>
      )}
    </span>
  );
}

function plural(n: number, one: string, many = `${one}s`) {
  return `${n.toLocaleString()} ${n === 1 ? one : many}`;
}

export default function LocationList({
  browseMode,
  filmGroups,
  placeGroups,
  expandedKey,
  selectedFilmKey,
  selectedPlaceKey,
  selectedLocationId,
  query,
  kindFilter,
  kindCounts,
  countryFilter,
  mediaFilter,
  countries,
  sort,
  viewMode,
  yearBounds,
  yearRange,
  yearHistogram,
  page,
  totalPages,
  groupsTotal,
  locationTotal,
  showing,
  onBrowseModeChange,
  onKindChange,
  onCountryChange,
  onMediaChange,
  onSortChange,
  onViewModeChange,
  onYearRangeChange,
  onQueryChange,
  onClearFilters,
  onPageChange,
  onToggleExpand,
  onSelectFilm,
  onSelectPlace,
  onSelectLocation,
}: Props) {
  const [refineOpen, setRefineOpen] = useState(false);
  const yearActive = yearRange[0] !== yearBounds[0] || yearRange[1] !== yearBounds[1];

  const activeChips: { key: string; label: string; clear: () => void }[] = [];
  if (query.trim()) activeChips.push({ key: "q", label: `“${query.trim()}”`, clear: () => onQueryChange("") });
  if (kindFilter !== "all")
    activeChips.push({ key: "kind", label: kindFilter === "movie" ? "Films" : "Series", clear: () => onKindChange("all") });
  if (yearActive)
    activeChips.push({ key: "year", label: `${yearRange[0]}–${yearRange[1]}`, clear: () => onYearRangeChange(yearBounds) });
  if (countryFilter !== "all")
    activeChips.push({ key: "country", label: countryFilter, clear: () => onCountryChange("all") });
  if (mediaFilter !== "all")
    activeChips.push({
      key: "media",
      label: MEDIA_FILTER_OPTIONS.find((o) => o.value === mediaFilter)?.label ?? mediaFilter,
      clear: () => onMediaChange("all"),
    });

  const refineCount = (yearActive ? 1 : 0) + (countryFilter !== "all" ? 1 : 0) + (mediaFilter !== "all" ? 1 : 0);
  const noun = browseMode === "films" ? "title" : "place";

  return (
    <div className="location-list">
      <div className="list-head">
        <p className="list-total" aria-live="polite">
          <strong>{locationTotal.toLocaleString()}</strong>{" "}
          <span>{locationTotal === 1 ? "location" : "locations"}</span>
          <span className="list-total-sep" aria-hidden>
            ·
          </span>
          <span>{plural(groupsTotal, noun)}</span>
        </p>

        <div className="segmented" role="group" aria-label="Type">
          {(
            [
              ["all", "All", null],
              ["movie", "Films", <IconFilm key="f" size={15} />],
              ["series", "Series", <IconTv key="s" size={15} />],
            ] as const
          ).map(([value, label, icon]) => (
            <button
              key={value}
              type="button"
              aria-pressed={kindFilter === value}
              className={`segment kind-${value} ${kindFilter === value ? "is-active" : ""}`}
              onClick={() => onKindChange(value)}
            >
              {icon && <span className="segment-icon">{icon}</span>}
              <span>{label}</span>
              <span className="segment-count">{kindCounts[value].toLocaleString()}</span>
            </button>
          ))}
        </div>

        <div className="list-toolbar">
          <div className="tabs" role="group" aria-label="Browse by">
            {BROWSE_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={browseMode === option.value}
                className={`tab ${browseMode === option.value ? "is-active" : ""}`}
                onClick={() => onBrowseModeChange(option.value)}
              >
                {option.value === "films" ? "Titles" : "Places"}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={`refine-toggle ${refineOpen ? "is-open" : ""}`}
            aria-expanded={refineOpen}
            aria-controls="refine-panel"
            onClick={() => setRefineOpen((open) => !open)}
          >
            <IconSliders size={16} />
            <span>Refine</span>
            {refineCount > 0 && <span className="refine-badge">{refineCount}</span>}
          </button>
        </div>

        <div id="refine-panel" className={`refine ${refineOpen ? "is-open" : ""}`} hidden={!refineOpen}>
          <YearRange
            min={yearBounds[0]}
            max={yearBounds[1]}
            value={yearRange}
            histogram={yearHistogram}
            onChange={onYearRangeChange}
          />
          <div className="refine-grid">
            <label className="field">
              <span className="field-label">Country</span>
              <select className="select" value={countryFilter} onChange={(e) => onCountryChange(e.target.value)}>
                <option value="all">All countries</option>
                {countries.map((country) => (
                  <option key={country} value={country}>
                    {country}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Media</span>
              <select
                className="select"
                value={mediaFilter}
                onChange={(e) => onMediaChange(e.target.value as MediaFilter)}
              >
                {MEDIA_FILTER_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Sort</span>
              <select className="select" value={sort} onChange={(e) => onSortChange(e.target.value as SortOption)}>
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="field">
              <span className="field-label">View</span>
              <div className="view-switch" role="group" aria-label="View mode">
                {VIEW_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={viewMode === option.value}
                    aria-label={option.label}
                    title={option.label}
                    className={`view-btn ${viewMode === option.value ? "is-active" : ""}`}
                    onClick={() => onViewModeChange(option.value)}
                  >
                    {VIEW_ICONS[option.value]}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {activeChips.length > 0 && (
          <div className="chips" aria-label="Active filters">
            {activeChips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                className="chip"
                onClick={chip.clear}
                aria-label={`Remove filter ${chip.label}`}
              >
                {chip.label}
                <span aria-hidden>×</span>
              </button>
            ))}
            <button type="button" className="chip-clear" onClick={onClearFilters}>
              Reset all
            </button>
          </div>
        )}
      </div>

      <div className="list-scroll">
        <ul className={`list-items view-${viewMode}`}>
          {browseMode === "films" &&
            filmGroups.map((group) => {
              const expanded = expandedKey === group.key;
              const selected = selectedFilmKey === group.key;
              const thumbUrl = group.posterUrl || group.imageUrl;
              const badges =
                group.locations.length === 1 ? mediaBadges(group.locations[0]).filter((b) => b.key === "no-photo") : [];
              return (
                <li key={group.key} className={`catalog-item ${selected ? "is-selected" : ""}`}>
                  <div className="catalog-parent">
                    <button type="button" className="catalog-main" onClick={() => onSelectFilm(group)}>
                      <Thumb src={thumbUrl} poster={Boolean(group.posterUrl)} kind={group.kind} label={group.title} />
                      <span className="list-copy">
                        <span className="list-title">{group.title}</span>
                        <span className="list-meta">
                          <span className={`kind-dot kind-${group.kind}`} aria-hidden />
                          {group.kind === "series" ? "Series" : "Film"}
                          {group.year ? ` · ${group.year}` : ""}
                        </span>
                        <span className="list-sub">
                          <IconPin size={12} /> {plural(group.locations.length, "location")}
                          {badges.map((badge) => (
                            <span key={badge.key} className="media-badge">
                              {badge.label}
                            </span>
                          ))}
                        </span>
                      </span>
                    </button>
                    {group.locations.length > 1 && (
                      <button
                        type="button"
                        className={`catalog-expand ${expanded ? "is-open" : ""}`}
                        aria-expanded={expanded}
                        aria-label={expanded ? `Hide ${group.title} locations` : `Show ${group.title} locations`}
                        onClick={() => onToggleExpand(group.key)}
                      >
                        <IconChevron size={16} />
                      </button>
                    )}
                  </div>
                  {expanded && group.locations.length > 1 && (
                    <ul className="catalog-children">
                      {group.locations.map((loc) => (
                        <li key={loc.id}>
                          <button
                            type="button"
                            className={`catalog-child ${selectedLocationId === loc.id ? "is-selected" : ""}`}
                            onClick={() => onSelectLocation(loc)}
                          >
                            <span className="catalog-child-title">{loc.name}</span>
                            <span className="catalog-child-meta">{loc.country}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}

          {browseMode === "places" &&
            placeGroups.map((group) => {
              const expanded = expandedKey === group.key;
              const selected = selectedPlaceKey === group.key;
              const thumbUrl = group.imageUrl || group.posterUrl || "";
              return (
                <li key={group.key} className={`catalog-item ${selected ? "is-selected" : ""}`}>
                  <div className="catalog-parent">
                    <button type="button" className="catalog-main" onClick={() => onSelectPlace(group)}>
                      <Thumb src={thumbUrl} label={group.name} />
                      <span className="list-copy">
                        <span className="list-title">{group.name}</span>
                        <span className="list-meta">{group.country}</span>
                        <span className="list-sub">
                          <IconFilm size={12} /> {plural(group.locations.length, "title")}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      className={`catalog-expand ${expanded ? "is-open" : ""}`}
                      aria-expanded={expanded}
                      aria-label={expanded ? `Hide titles at ${group.name}` : `Show titles at ${group.name}`}
                      onClick={() => onToggleExpand(group.key)}
                    >
                      <IconChevron size={16} />
                    </button>
                  </div>
                  {expanded && (
                    <ul className="catalog-children">
                      {group.locations.map((loc) => (
                        <li key={loc.id}>
                          <button
                            type="button"
                            className={`catalog-child ${selectedLocationId === loc.id ? "is-selected" : ""}`}
                            onClick={() => onSelectLocation(loc)}
                          >
                            <span className="catalog-child-title">
                              <span className={`kind-dot kind-${loc.kind}`} aria-hidden /> {loc.title}
                            </span>
                            <span className="catalog-child-meta">
                              {loc.kind === "series" ? "Series" : "Film"}
                              {loc.year ? ` · ${loc.year}` : ""}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
        </ul>

        {groupsTotal === 0 && (
          <div className="list-empty">
            <span className="list-empty-art" aria-hidden>
              <IconFilm size={28} />
            </span>
            <p className="list-empty-title">Nothing in the can</p>
            <p>No {browseMode === "films" ? "titles" : "places"} match these filters.</p>
            <button type="button" className="ghost-btn" onClick={onClearFilters}>
              Reset filters
            </button>
          </div>
        )}
      </div>

      {groupsTotal > 0 && (
        <nav className="list-pagination" aria-label="Pagination">
          <button
            type="button"
            className="page-btn"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            aria-label="Previous page"
          >
            <IconChevron size={16} style={{ transform: "rotate(180deg)" }} />
          </button>
          <span className="page-indicator">
            {showing}
            <span className="page-of">
              Page {page} / {totalPages}
            </span>
          </span>
          <button
            type="button"
            className="page-btn"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
            aria-label="Next page"
          >
            <IconChevron size={16} />
          </button>
        </nav>
      )}
    </div>
  );
}
