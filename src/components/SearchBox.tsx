"use client";

import { useTranslations } from "next-intl";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { IconClose, IconFilm, IconGlobe, IconPin, IconSearch, IconTv } from "@/components/Icons";
import { useRouter } from "@/i18n/navigation";
import type { FilmGroup } from "@/lib/catalog";
import { sizedImage } from "@/lib/media";
import type { FilmLocation } from "@/lib/types";

export type CountryEntry = { country: string; count: number };

export type PlaceEntry = {
  key: string;
  name: string;
  country: string;
  locations: FilmLocation[];
};

/** A catalogue hit from /api/titles/search (may have no location yet). */
export type CatalogueHit = {
  qid: string;
  title: string;
  originalTitle?: string;
  kind: "movie" | "series";
  year?: number;
  country?: string;
  posterUrl?: string;
  locationCount: number;
};

export type SearchPick =
  | { type: "title"; group: FilmGroup }
  | { type: "catalogue"; hit: CatalogueHit }
  | { type: "place"; place: PlaceEntry }
  | { type: "country"; country: string };

type Props = {
  query: string;
  onQueryChange: (value: string) => void;
  onPick: (pick: SearchPick) => void;
  titles: FilmGroup[];
  places: PlaceEntry[];
  countries: CountryEntry[];
  matchCount: number;
};

type Option = { key: string; pick: SearchPick };

function score(text: string, q: string): number {
  const t = text.toLowerCase();
  if (t === q) return 0;
  if (t.startsWith(q)) return 1;
  const idx = t.indexOf(q);
  if (idx < 0) return -1;
  const prev = t[idx - 1];
  return prev === " " || prev === "-" || prev === "(" ? 2 : 3;
}

function rank<T>(items: T[], q: string, text: (item: T) => string, limit: number): T[] {
  const scored: { item: T; s: number; len: number }[] = [];
  for (const item of items) {
    const value = text(item);
    const s = score(value, q);
    if (s >= 0) scored.push({ item, s, len: value.length });
  }
  scored.sort((a, b) => a.s - b.s || a.len - b.len);
  return scored.slice(0, limit).map((x) => x.item);
}

function Highlight({ text, q }: { text: string; q: string }) {
  const idx = text.toLowerCase().indexOf(q);
  if (!q || idx < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <mark>{text.slice(idx, idx + q.length)}</mark>
      {text.slice(idx + q.length)}
    </>
  );
}

export default function SearchBox({
  query,
  onQueryChange,
  onPick,
  titles,
  places,
  countries,
  matchCount,
}: Props) {
  const tSearch = useTranslations("Search");
  const tList = useTranslations("List");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const q = query.trim().toLowerCase();
  const router = useRouter();
  const [catalogue, setCatalogue] = useState<{ q: string; hits: CatalogueHit[]; total: number }>({
    q: "",
    hits: [],
    total: 0,
  });

  // Whole-catalogue search (incl. titles without locations), debounced.
  useEffect(() => {
    if (q.length < 2) return;
    const controller = new AbortController();
    const id = window.setTimeout(() => {
      fetch(`/api/titles/search?q=${encodeURIComponent(q)}&limit=8`, { signal: controller.signal })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { results: CatalogueHit[]; catalogue: { titles: number } } | null) => {
          if (data) setCatalogue({ q, hits: data.results, total: data.catalogue.titles });
        })
        .catch(() => {});
    }, 180);
    return () => {
      window.clearTimeout(id);
      controller.abort();
    };
  }, [q]);

  const results = useMemo(() => {
    if (q.length < 1) return { titles: [], places: [], countries: [] };
    return {
      titles: rank(titles, q, (g) => g.title, 6),
      places: rank(places, q, (l) => l.name, 4),
      countries: rank(countries, q, (c) => c.country, 3),
    };
  }, [q, titles, places, countries]);

  // Catalogue hits not already listed above (matched on title + year).
  const catalogueHits = useMemo(() => {
    if (catalogue.q !== q || q.length < 2) return [];
    const shown = new Set(results.titles.map((g) => `${g.title.toLowerCase()}|${g.year ?? ""}`));
    return catalogue.hits
      .filter((h) => !shown.has(`${h.title.toLowerCase()}|${h.year ?? ""}`))
      .slice(0, 5);
  }, [catalogue, q, results.titles]);

  const options: Option[] = useMemo(
    () => [
      ...results.titles.map((group) => ({
        key: `t-${group.key}`,
        pick: { type: "title", group } as SearchPick,
      })),
      ...catalogueHits.map((hit) => ({
        key: `q-${hit.qid}`,
        pick: { type: "catalogue", hit } as SearchPick,
      })),
      ...results.places.map((place) => ({
        key: `p-${place.key}`,
        pick: { type: "place", place } as SearchPick,
      })),
      ...results.countries.map((c) => ({
        key: `c-${c.country}`,
        pick: { type: "country", country: c.country } as SearchPick,
      })),
    ],
    [results, catalogueHits],
  );

  const showList = open && q.length > 0;
  const activeIndex = Math.min(active, Math.max(options.length - 1, 0));

  // "/" or Ctrl/Cmd+K focuses search from anywhere.
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if ((event.key === "/" && !typing) || (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey))) {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);

  const choose = (option: Option | undefined) => {
    if (!option) return;
    if (option.pick.type === "catalogue") {
      router.push(`/title/${option.pick.hit.qid}`);
    } else {
      onPick(option.pick);
    }
    setOpen(false);
    inputRef.current?.blur();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActive((i) => (options.length ? (Math.min(i, options.length - 1) + 1) % options.length : 0));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) =>
        options.length ? (Math.min(i, options.length - 1) - 1 + options.length) % options.length : 0,
      );
    } else if (event.key === "Enter") {
      if (showList && options.length) {
        event.preventDefault();
        choose(options[activeIndex]);
      }
    } else if (event.key === "Escape") {
      event.stopPropagation();
      if (showList) setOpen(false);
      else if (query) onQueryChange("");
      else inputRef.current?.blur();
    }
  };

  const catalogueBase = results.titles.length;
  const placeBase = catalogueBase + catalogueHits.length;
  const countryBase = placeBase + results.places.length;
  const renderOption = (option: Option, i: number, body: ReactNode) => {
    return (
      <li
        key={option.key}
        id={`${listId}-${i}`}
        role="option"
        aria-selected={i === activeIndex}
        className={`search-option ${i === activeIndex ? "is-active" : ""}`}
        onPointerMove={() => setActive(i)}
        onPointerDown={(e) => e.preventDefault()}
        onClick={() => choose(option)}
      >
        {body}
      </li>
    );
  };

  return (
    <div className={`search ${showList ? "is-open" : ""}`} ref={rootRef}>
      <label className="sr-only" htmlFor="location-search">
        {tSearch("placeholder")}
      </label>
      <span className="search-icon" aria-hidden>
        <IconSearch size={17} />
      </span>
      <input
        ref={inputRef}
        id="location-search"
        type="search"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && options.length ? `${listId}-${activeIndex}` : undefined}
        autoComplete="off"
        spellCheck={false}
        placeholder={tSearch("placeholder")}
        value={query}
        onChange={(e) => {
          onQueryChange(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        className="search-input"
      />
      {query ? (
        <button
          type="button"
          className="search-clear"
          aria-label={tSearch("clear")}
          onClick={() => {
            onQueryChange("");
            inputRef.current?.focus();
          }}
        >
          <IconClose size={15} />
        </button>
      ) : (
        <kbd className="search-kbd" aria-hidden>
          /
        </kbd>
      )}

      {showList && (
        <div className="search-pop">
          <ul id={listId} role="listbox" aria-label={tSearch("suggestions")} className="search-list">
            {results.titles.length > 0 && (
              <li role="presentation" className="search-group">{tSearch("titles")}</li>
            )}
            {results.titles.map((group, n) =>
              renderOption(
                { key: `t-${group.key}`, pick: { type: "title", group } },
                n,
                <>
                  <span className={`search-thumb kind-${group.kind}`} aria-hidden>
                    {group.posterUrl || group.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={sizedImage(group.posterUrl || group.imageUrl, 96)}
                        alt=""
                        loading="lazy"
                        decoding="async"
                      />
                    ) : group.kind === "series" ? (
                      <IconTv size={16} />
                    ) : (
                      <IconFilm size={16} />
                    )}
                  </span>
                  <span className="search-copy">
                    <span className="search-title">
                      <Highlight text={group.title} q={q} />
                    </span>
                    <span className="search-meta">
                      <span className={`kind-dot kind-${group.kind}`} aria-hidden />
                      {group.kind === "series" ? tList("kindSeries") : tList("kindFilm")}
                      {group.year ? ` · ${group.year}` : ""} · {tList("locationsCount", { count: group.locations.length })}
                    </span>
                  </span>
                </>,
              ),
            )}
            {catalogueHits.length > 0 && (
              <li role="presentation" className="search-group">{tSearch("catalogue")}</li>
            )}
            {catalogueHits.map((hit, n) =>
              renderOption(
                { key: `q-${hit.qid}`, pick: { type: "catalogue", hit } },
                catalogueBase + n,
                <>
                  <span className={`search-thumb kind-${hit.kind}`} aria-hidden>
                    {hit.posterUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={sizedImage(hit.posterUrl, 96)} alt="" loading="lazy" decoding="async" />
                    ) : hit.kind === "series" ? (
                      <IconTv size={16} />
                    ) : (
                      <IconFilm size={16} />
                    )}
                  </span>
                  <span className="search-copy">
                    <span className="search-title">
                      <Highlight text={hit.title} q={q} />
                      {hit.locationCount === 0 && (
                        <span className="search-badge-none">{tSearch("noLocationYet")}</span>
                      )}
                    </span>
                    <span className="search-meta">
                      <span className={`kind-dot kind-${hit.kind}`} aria-hidden />
                      {hit.kind === "series" ? tList("kindSeries") : tList("kindFilm")}
                      {hit.year ? ` · ${hit.year}` : ""}
                      {hit.originalTitle && hit.originalTitle !== hit.title ? ` · ${hit.originalTitle}` : ""}
                      {hit.locationCount > 0 ? ` · ${tList("locationsCount", { count: hit.locationCount })}` : ""}
                    </span>
                  </span>
                </>,
              ),
            )}
            {results.places.length > 0 && (
              <li role="presentation" className="search-group">{tSearch("places")}</li>
            )}
            {results.places.map((place, n) =>
              renderOption(
                { key: `p-${place.key}`, pick: { type: "place", place } },
                placeBase + n,
                <>
                  <span className="search-thumb search-thumb-icon" aria-hidden>
                    <IconPin size={16} />
                  </span>
                  <span className="search-copy">
                    <span className="search-title">
                      <Highlight text={place.name} q={q} />
                    </span>
                    <span className="search-meta">
                      {place.country ? `${place.country} · ` : ""}
                      {place.locations.length === 1
                        ? place.locations[0].title
                        : tList("titlesCount", { count: place.locations.length })}
                    </span>
                  </span>
                </>,
              ),
            )}
            {results.countries.length > 0 && (
              <li role="presentation" className="search-group">{tSearch("countries")}</li>
            )}
            {results.countries.map((c, n) =>
              renderOption(
                { key: `c-${c.country}`, pick: { type: "country", country: c.country } },
                countryBase + n,
                <>
                  <span className="search-thumb search-thumb-icon" aria-hidden>
                    <IconGlobe size={16} />
                  </span>
                  <span className="search-copy">
                    <span className="search-title">
                      <Highlight text={c.country} q={q} />
                    </span>
                    <span className="search-meta">
                      {tList("locationsCount", { count: c.count })} · filter the map
                    </span>
                  </span>
                </>,
              ),
            )}
            {options.length === 0 && (
              <li role="presentation" className="search-empty">
                No titles, places or countries match &ldquo;{query.trim()}&rdquo;.
              </li>
            )}
          </ul>
          <div className="search-foot" aria-hidden>
            <span>
              <kbd>↑</kbd>
              <kbd>↓</kbd> navigate
            </span>
            <span>
              <kbd>↵</kbd> fly there
            </span>
            <span className="search-foot-count">
              {matchCount.toLocaleString()} matching on map
              {catalogue.total > 0 ? ` · ${tSearch("catalogueCount", { count: catalogue.total })}` : ""}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
