import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { getMapMeta } from "@/lib/locations";
import { posterUrlFromFile } from "@/lib/titles";

/**
 * Natural-language search over the catalogue + filming locations.
 *
 * Two layers:
 *  1. A built-in parser that turns plain-English questions into filters
 *     (kind, country, decade, year, genre, person, title words). No key, no cost.
 *  2. Optional LLM parsing: when a provider key is set (MAMMOUTH_API_KEY,
 *     ARK_API_KEY or OPENAI_API_KEY), the model turns the question into the
 *     same filter shape. Any failure falls back to layer 1.
 */

export type AiFilters = {
  kind?: "movie" | "series";
  country?: string;
  countryLabel?: string;
  yearFrom?: number;
  yearTo?: number;
  decade?: number;
  genre?: string;
  person?: string;
  personRole?: "cast" | "director" | "any";
  text?: string;
};

export type AiSearchResult = {
  qid: string;
  title: string;
  originalTitle?: string;
  kind: "movie" | "series";
  year?: number;
  posterUrl?: string;
  locationCount: number;
  countries: string[];
};

export type AiSearchResponse = {
  query: string;
  answer: string;
  filters: AiFilters;
  results: AiSearchResult[];
  total: number;
  usedLlm: boolean;
  llmProvider?: string;
  llmModel?: string;
};

/** Common place words people type that are not exact DB country names. */
const PLACE_WORDS: [RegExp, string][] = [
  [/\b(u\.?k\.?|uk|britain|great britain|england|scotland|wales|northern ireland)\b/i, "United Kingdom"],
  [/\b(u\.?s\.?a\.?|usa|america|united states of america)\b/i, "United States"],
  [/\b(u\.?a\.?e\.?|emirates|dubai|abu dhabi)\b/i, "United Arab Emirates"],
  [/\b(holland|the netherlands)\b/i, "Netherlands"],
  [/\b(czechia)\b/i, "Czech Republic"],
  [/\b(south korea|korea)\b/i, "South Korea"],
  [/\b(russia|soviet union)\b/i, "Russia"],
  [/\b(new york city|nyc)\b/i, "United States"],
];

const GENRE_WORDS: [RegExp, string][] = [
  [/\b(sci[-\s]?fi|science[-\s]?fiction)\b/i, "science fiction"],
  [/\b(rom[-\s]?com|romantic comed(?:y|ies))\b/i, "romantic comedy"],
  [/\b(biopic|biographical|biography)\b/i, "biographical"],
  [/\b(horror|scary|spooky)\b/i, "horror"],
  [/\b(thriller|suspense)\b/i, "thriller"],
  [/\b(romance|romantic)\b/i, "romance"],
  [/\b(comedy|comedies|funny)\b/i, "comedy"],
  [/\b(crime|gangster|heist)\b/i, "crime"],
  [/\b(drama|dramas)\b/i, "drama"],
  [/\b(action)\b/i, "action"],
  [/\b(adventure)\b/i, "adventure"],
  [/\b(fantasy)\b/i, "fantasy"],
  [/\b(animation|animated|cartoon)\b/i, "animated"],
  [/\b(documentar(?:y|ies)|documentary)\b/i, "documentary"],
  [/\b(musical|musicals)\b/i, "musical"],
  [/\b(mystery)\b/i, "mystery"],
  [/\b(war)\b/i, "war"],
  [/\b(western|westerns)\b/i, "Western"],
  [/\b(historical|history)\b/i, "historical"],
  [/\b(spy|espionage)\b/i, "spy"],
  [/\b(superhero)\b/i, "superhero"],
  [/\b(kids|children|family)\b/i, "children's"],
  [/\b(sport|sports)\b/i, "sport"],
];

const DECADE_WORDS: Record<string, number> = {
  twenties: 1920,
  thirties: 1930,
  forties: 1940,
  fifties: 1950,
  sixties: 1960,
  seventies: 1970,
  eighties: 1980,
  nineties: 1990,
  noughties: 2000,
  twothousands: 2000,
  "two thousands": 2000,
  tens: 2010,
  "twenty tens": 2010,
  "two thousands tens": 2010,
  "two thousands twenties": 2020,
};

const FILLER =
  /\b(find|show|give|list|me|some|any|the|a|an|of|in|on|at|from|by|with|and|or|to|for|that|which|who|what|where|was|were|is|are|be|been|about|into|during|between|shot|filmed|filming|film|films|movie|movies|series|tv|show|shows|television|best|top|popular|good|great|classic|new|old|made|set|located|location|locations|place|places|watch|see|i|want|looking|look|need|around|near|genre|starring|star|stars|actor|actress|director|directed|featuring|cast|feat|by|like)\b/gi;

function normalize(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function escapeLike(value: string): string {
  return value.replace(/[%_\\]/g, "\\$&");
}

function parseDecade(text: string): { decade?: number; rest: string } {
  // "the 1990s", "1990s", "90s"
  const m = text.match(/\b(19\d0|20\d0)[’']?s\b/i) ?? text.match(/\b(\d0)[’']?s\b/i);
  if (m) {
    const raw = Number(m[1]);
    const decade = raw < 100 ? (raw > 30 ? 1900 + raw : 2000 + raw) : raw;
    return { decade, rest: text.replace(m[0], " ") };
  }
  for (const [word, decade] of Object.entries(DECADE_WORDS)) {
    const re = new RegExp(`\\b${word}\\b`, "i");
    if (re.test(text)) return { decade, rest: text.replace(re, " ") };
  }
  return { rest: text };
}

/**
 * Built-in parser. Pure function, so it can be tested and reused on any text.
 */
export function parseAiQuery(
  query: string,
  countryNames: string[],
): AiFilters {
  const original = normalize(query);
  let work = original;
  const filters: AiFilters = {};

  // Decade first (before plain year).
  const dec = parseDecade(work);
  work = dec.rest;
  if (dec.decade != null) {
    filters.decade = dec.decade;
    filters.yearFrom = dec.decade;
    filters.yearTo = dec.decade + 9;
  }

  // Exact year only when no decade matched.
  if (filters.decade == null) {
    const y = work.match(/\b(19[0-2]\d|202\d)\b/);
    if (y) {
      const year = Number(y[1]);
      filters.yearFrom = year;
      filters.yearTo = year;
      work = work.replace(y[0], " ");
    }
  }

  // Kind.
  if (/\b(tv\s*series|tv\s*show|television\s*series|series|tv|sitcom|shows?)\b/i.test(work)) {
    filters.kind = "series";
    work = work.replace(/\b(tv\s*series|tv\s*show|television\s*series|series|tv|sitcom|shows?)\b/gi, " ");
  } else if (/\b(movies?|films?|cinema|pictures?)\b/i.test(work)) {
    filters.kind = "movie";
    work = work.replace(/\b(movies?|films?|cinema|pictures?)\b/gi, " ");
  }

  // Country / place words. Longest DB country names first.
  const names = [...countryNames].filter(Boolean).sort((a, b) => b.length - a.length);
  let countryHit = false;
  for (const name of names) {
    const re = new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
    if (re.test(work)) {
      filters.country = name;
      filters.countryLabel = name;
      work = work.replace(re, " ");
      countryHit = true;
      break;
    }
  }
  if (!countryHit) {
    for (const [re, name] of PLACE_WORDS) {
      const m = work.match(re);
      if (m) {
        filters.country = name;
        filters.countryLabel = m[0];
        work = work.replace(re, " ");
        break;
      }
    }
  }

  // Genre.
  for (const [re, genre] of GENRE_WORDS) {
    if (re.test(work)) {
      filters.genre = genre;
      work = work.replace(re, " ");
      break;
    }
  }

  // Person: "starring X", "with X", "directed by X", "by X".
  const director = original.match(/\b(?:directed by|director)\s+([\p{L}][\p{L}'.\-\s]{1,50})/u);
  const cast = original.match(
    /\b(?:starring|stars|starred by|featuring|with actor|with actress|actor|actress|cast)\s+([\p{L}][\p{L}'.\-\s]{1,50})/u,
  );
  const cleanName = (raw: string) =>
    raw
      .replace(/\b(in|from|the|a|an|that|which|who|where|and|or|filmed|shot|movie|movies|film|films|series|about|during|of)\b.*$/i, "")
      .trim();
  if (director) {
    const name = cleanName(director[1]);
    if (name.length >= 2) {
      filters.person = name;
      filters.personRole = "director";
    }
  } else if (cast) {
    const name = cleanName(cast[1]);
    if (name.length >= 2) {
      filters.person = name;
      filters.personRole = "cast";
    }
  }
  if (filters.person) {
    const p = normalize(filters.person);
    work = work.replace(p, " ");
  }

  // Remaining meaningful words become a loose title search.
  const leftover = work
    .replace(FILLER, " ")
    .replace(/[^\p{L}\p{N}'\s-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (leftover.length >= 2) {
    filters.text = leftover;
  }
  return filters;
}

function hasFilters(f: AiFilters): boolean {
  return Boolean(
    f.kind || f.country || f.decade != null || f.yearFrom != null || f.genre || f.person || f.text,
  );
}

/* ---------------------------- optional LLM parsing --------------------------- */

type LlmConfig = { key: string; baseUrl: string; model: string; name: string };

/** Configured OpenAI-compatible providers, tried in this order. */
function llmConfigs(): LlmConfig[] {
  const configs: LlmConfig[] = [];
  const add = (
    name: string,
    key: string | undefined,
    baseUrl: string | undefined,
    model: string | undefined,
    defaultBaseUrl: string,
    defaultModel: string,
  ) => {
    if (!key?.trim()) return;
    configs.push({
      name,
      key: key.trim(),
      baseUrl: (baseUrl?.trim() || defaultBaseUrl).replace(/\/$/, ""),
      model: model?.trim() || defaultModel,
    });
  };
  // Mammouth tries the fast draft model first, then the main model.
  const mmKey = process.env.MAMMOUTH_API_KEY;
  const mmBase = process.env.MAMMOUTH_BASE_URL;
  const mmModel = process.env.MAMMOUTH_MODEL?.trim() || "gpt-4.1";
  const mmDraft = process.env.MAMMOUTH_MODEL_DRAFT?.trim();
  if (mmDraft && mmDraft !== mmModel) {
    add("mammouth", mmKey, mmBase, mmDraft, "https://api.mammouth.ai/v1", "gpt-4.1-mini");
  }
  add("mammouth", mmKey, mmBase, mmModel, "https://api.mammouth.ai/v1", "gpt-4.1");
  add(
    "ark",
    process.env.ARK_API_KEY,
    process.env.ARK_BASE_URL,
    process.env.ARK_CHAT_MODEL,
    "https://ark.ap-southeast.bytepluses.com/api/v3",
    "glm-5-2-260617",
  );
  add(
    "openai",
    process.env.OPENAI_API_KEY,
    process.env.OPENAI_BASE_URL,
    process.env.OPENAI_MODEL,
    "https://api.openai.com/v1",
    "gpt-4o-mini",
  );
  return configs;
}

/** Some providers wrap JSON in ```json fences or add extra text around it. */
function parseJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  for (const candidate of [unfenced, trimmed]) {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      /* try the next form */
    }
  }
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start >= 0 && end > start) {
    try {
      const parsed = JSON.parse(trimmed.slice(start, end + 1)) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      /* ignore */
    }
  }
  return null;
}

type LlmParseResult = { filters: AiFilters; provider: string; model: string };

async function llmParseFilters(
  query: string,
  countryNames: string[],
): Promise<LlmParseResult | null> {
  const configs = llmConfigs();
  if (!configs.length) return null;
  const system = [
    "You turn a user's film-location question into JSON search filters.",
    'Return only JSON: {"kind":"movie"|"series"|null,"country":string|null,"yearFrom":number|null,"yearTo":number|null,"decade":number|null,"genre":string|null,"person":string|null,"personRole":"cast"|"director"|"any"|null,"text":string|null}.',
    "Use null when a field is unknown. country must be one of the known filming countries or null.",
    "decade is the starting year, e.g. 1990 for the 1990s. genre is one short lowercase word such as horror, comedy, drama, action, romance, thriller, science fiction, crime, fantasy, animated, documentary, musical, war, Western, biographical.",
    "person is a single person's name when the question names an actor, actress or director. text is leftover title words, or null.",
    "Known countries: " + countryNames.slice(0, 200).join(", "),
  ].join("\n");
  for (const cfg of configs) {
    try {
      const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${cfg.key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: cfg.model,
          temperature: 0,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: system },
            { role: "user", content: query },
          ],
        }),
        signal: AbortSignal.timeout(12_000),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        choices?: { message?: { content?: string } }[];
      };
      const raw = data.choices?.[0]?.message?.content;
      if (!raw) continue;
      const parsed = parseJsonObject(raw);
      if (!parsed) continue;
      const out: AiFilters = {};
      if (parsed.kind === "movie" || parsed.kind === "series") out.kind = parsed.kind;
      if (typeof parsed.country === "string" && parsed.country.trim()) out.country = parsed.country.trim();
      for (const key of ["yearFrom", "yearTo", "decade"] as const) {
        const n = Number(parsed[key]);
        if (parsed[key] != null && Number.isFinite(n) && n > 1800 && n < 2100) out[key] = Math.round(n);
      }
      if (out.decade != null && out.yearFrom == null) {
        out.yearFrom = out.decade;
        out.yearTo = out.yearTo ?? out.decade + 9;
      }
      if (typeof parsed.genre === "string" && parsed.genre.trim()) out.genre = parsed.genre.trim();
      if (typeof parsed.person === "string" && parsed.person.trim()) {
        out.person = parsed.person.trim();
        out.personRole =
          parsed.personRole === "cast" || parsed.personRole === "director" ? parsed.personRole : "any";
      }
      if (typeof parsed.text === "string" && parsed.text.trim()) out.text = parsed.text.trim();
      return hasFilters(out) ? { filters: out, provider: cfg.name, model: cfg.model } : null;
    } catch {
      // Try the next configured provider.
    }
  }
  return null;
}

/* --------------------------------- DB search -------------------------------- */

function jsonbNameCondition(factTypes: string[], value: string, exact: boolean) {
  const like = exact ? sql`lower(n) = lower(${value})` : sql`lower(n) LIKE lower(${"%" + escapeLike(value) + "%"})`;
  return sql`EXISTS (
    SELECT 1
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(t.facts) = 'array' THEN t.facts ELSE '[]'::jsonb END) f,
         jsonb_array_elements_text(CASE WHEN jsonb_typeof(f->'names') = 'array' THEN f->'names' ELSE '[]'::jsonb END) n
    WHERE f->>'t' IN (${sql.join(factTypes.map((k) => sql`${k}`), sql`, `)})
      AND ${like}
  )`;
}

/** Cleared when the database has no fact_text column yet (older deploy). */
let factTextAvailable = true;

export async function runAiSearch(query: string): Promise<AiSearchResponse> {
  const db = getDb();
  const meta = await getMapMeta({}, { countryLimit: 400, skipHistogram: true });
  const countryNames = meta.countries.map((c) => c.country);

  const local = parseAiQuery(query, countryNames);
  const llmResult = await llmParseFilters(query, countryNames).catch(() => null);
  const llm = llmResult?.filters ?? null;
  const llmProvider = llmResult?.provider;
  const llmModel = llmResult?.model;
  const usedLlm = llm != null;
  const filters: AiFilters = llm ? { ...local, ...stripNulls(llm) } : local;

  if (!hasFilters(filters)) {
    return {
      query,
      answer: `I could not understand what to look for in “${query}”. Try something like “horror films filmed in Scotland in the 1990s” or “series with locations in New Zealand”.`,
      filters,
      results: [],
      total: 0,
      usedLlm,
      llmProvider,
      llmModel,
    };
  }

  type AiRow = {
    qid: string;
    title: string;
    original_title: string | null;
    kind: string;
    year: number | null;
    poster_file: string | null;
    sitelinks: number;
    location_count: number;
    countries: string[] | null;
  };
  const runQuery = (useFactText: boolean) => {
    const conditions = [sql`1 = 1`];
    if (filters.kind) conditions.push(sql`t.kind = ${filters.kind}`);
    if (filters.yearFrom != null) conditions.push(sql`t.year >= ${filters.yearFrom}`);
    if (filters.yearTo != null) conditions.push(sql`t.year <= ${filters.yearTo}`);
    if (filters.country) {
      conditions.push(sql`EXISTS (
        SELECT 1 FROM locations l
        WHERE l.title_qid = t.qid AND l.status = 'published' AND l.country = ${filters.country}
      )`);
    }
    if (filters.genre) {
      if (useFactText) {
        conditions.push(sql`t.fact_text LIKE ${"%" + escapeLike(normalize(filters.genre)) + "%"} ESCAPE '\\'`);
      }
      conditions.push(jsonbNameCondition(["genre"], filters.genre, false));
    }
    if (filters.person) {
      const roleTypes =
        filters.personRole === "director"
          ? ["director"]
          : filters.personRole === "cast"
            ? ["cast"]
            : ["cast", "director", "creator", "screenwriter", "producer", "composer"];
      if (useFactText) {
        conditions.push(sql`t.fact_text LIKE ${"%" + escapeLike(normalize(filters.person)) + "%"} ESCAPE '\\'`);
      }
      conditions.push(jsonbNameCondition(roleTypes, filters.person, false));
    }
    if (filters.text) {
      const words = normalize(filters.text)
        .split(" ")
        .filter((w) => w.length >= 2)
        .slice(0, 4);
      for (const word of words) {
        conditions.push(sql`t.search_text LIKE ${"%" + escapeLike(word) + "%"} ESCAPE '\\'`);
      }
    }
    const whereSql = sql.join(conditions, sql` AND `);
    return db.execute<AiRow>(sql`
      WITH matched AS (
        SELECT t.qid, t.title, t.original_title, t.kind, t.year, t.poster_file, t.sitelinks
        FROM titles t
        WHERE ${whereSql}
        ORDER BY t.sitelinks DESC
        LIMIT 600
      )
      SELECT * FROM (
      SELECT
        m.qid, m.title, m.original_title, m.kind, m.year, m.poster_file, m.sitelinks,
        COALESCE((
          SELECT COUNT(*)::int FROM locations l
          WHERE l.title_qid = m.qid AND l.status = 'published'
        ), 0) AS location_count,
        COALESCE((
          SELECT ARRAY(
            SELECT DISTINCT l.country FROM locations l
            WHERE l.title_qid = m.qid AND l.status = 'published' AND l.country <> ''
            ORDER BY l.country
            LIMIT 4
          )
        ), ARRAY[]::text[]) AS countries
      FROM matched m
    ) ranked
    ORDER BY (location_count > 0) DESC, location_count DESC, sitelinks DESC
    LIMIT 12
    `);
  };

  const wantsLocations = Boolean(filters.country || filters.genre || filters.person || filters.kind || filters.decade != null || filters.yearFrom != null);

  // Older databases may not have the fact_text column yet; retry without it.
  let rows: AiRow[];
  if (factTextAvailable) {
    try {
      rows = await runQuery(true);
    } catch (err) {
      if (!/fact_text/i.test(String((err as Error)?.message || err))) throw err;
      factTextAvailable = false;
      rows = await runQuery(false);
    }
  } else {
    rows = await runQuery(false);
  }

  const results: AiSearchResult[] = rows.map((r) => ({
    qid: r.qid,
    title: r.title,
    originalTitle: r.original_title || undefined,
    kind: r.kind === "series" ? "series" : "movie",
    year: r.year ?? undefined,
    posterUrl: posterUrlFromFile(r.poster_file),
    locationCount: Number(r.location_count ?? 0),
    countries: r.countries ?? [],
  }));

  // Total count would rescan the whole catalogue; show the top matches instead.
  const located = results.filter((r) => r.locationCount > 0);
  const labelParts: string[] = [];
  if (filters.kind === "series") labelParts.push("series");
  else if (filters.kind === "movie") labelParts.push("films");
  else labelParts.push("films and series");
  if (filters.genre) labelParts.unshift(filters.genre);
  if (filters.person) {
    const person = filters.person
      .split(" ")
      .map((word) => (word ? word[0].toUpperCase() + word.slice(1) : word))
      .join(" ");
    labelParts.push(
      filters.personRole === "director"
        ? `directed by ${person}`
        : filters.personRole === "cast"
          ? `with ${person}`
          : `by ${person}`,
    );
  }
  const whereParts: string[] = [];
  if (filters.country) whereParts.push(`filmed in ${filters.country}`);
  if (filters.decade != null) whereParts.push(`from the ${filters.decade}s`);
  else if (filters.yearFrom != null && filters.yearFrom === filters.yearTo) whereParts.push(`from ${filters.yearFrom}`);
  else if (filters.yearFrom != null || filters.yearTo != null) {
    whereParts.push(`from ${filters.yearFrom ?? "…"} to ${filters.yearTo ?? "…"}`);
  }
  if (filters.text) whereParts.push(`matching “${filters.text}”`);

  const subject = labelParts.join(" ");
  const whereText = whereParts.length ? ` ${whereParts.join(", ")}` : "";
  let answer: string;
  if (results.length === 0) {
    answer = `No ${subject}${whereText} were found in the catalogue. Try removing one filter or asking for a nearby country.`;
  } else if (wantsLocations && located.length > 0) {
    answer = `Top ${subject}${whereText}: ${located.length} of the ${results.length} best matches have filming locations on the map. Showing the ${results.length} strongest matches.`;
  } else {
    answer = `Showing ${results.length} best ${subject}${whereText}.`;
  }

  return {
    query,
    answer,
    filters,
    results,
    total: results.length,
    usedLlm,
    llmProvider,
    llmModel,
  };
}

function stripNulls(f: AiFilters): AiFilters {
  const out: AiFilters = {};
  for (const [k, v] of Object.entries(f)) {
    if (v !== null && v !== undefined && v !== "") (out as Record<string, unknown>)[k] = v;
  }
  return out;
}
