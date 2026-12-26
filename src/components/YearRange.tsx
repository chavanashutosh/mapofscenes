"use client";

import { useTranslations } from "next-intl";

type Props = {
  min: number;
  max: number;
  value: [number, number];
  /** Location counts per decade, keyed by decade start (e.g. 1990). */
  histogram: Map<number, number>;
  onChange: (value: [number, number]) => void;
};

export default function YearRange({ min, max, value, histogram, onChange }: Props) {
  const t = useTranslations("List");
  const [from, to] = value;
  const span = Math.max(max - min, 1);
  const decades: number[] = [];
  for (let d = Math.floor(min / 10) * 10; d <= max; d += 10) decades.push(d);
  const peak = Math.max(1, ...decades.map((d) => histogram.get(d) ?? 0));
  const left = ((from - min) / span) * 100;
  const right = 100 - ((to - min) / span) * 100;

  return (
    <div className="year-range">
      <div className="year-range-head">
        <span className="field-label">{t("releaseYears")}</span>
        <span className="year-range-value">
          {from} – {to}
        </span>
      </div>
      <div className="year-hist" aria-hidden>
        {decades.map((d) => {
          const count = histogram.get(d) ?? 0;
          const inRange = d + 9 >= from && d <= to;
          return (
            <span
              key={d}
              className={`year-hist-bar ${inRange ? "is-in" : ""}`}
              style={{ height: `${Math.max(6, (count / peak) * 100)}%` }}
              title={`${d}s · ${count}`}
            />
          );
        })}
      </div>
      <div className="year-slider">
        <span className="year-track" aria-hidden />
        <span className="year-fill" style={{ left: `${left}%`, right: `${right}%` }} aria-hidden />
        <input
          id="year-range-from"
          name="yearMin"
          type="range"
          min={min}
          max={max}
          step={1}
          value={from}
          aria-label={t("earliestYear")}
          onChange={(e) => onChange([Math.min(Number(e.target.value), to), to])}
        />
        <input
          id="year-range-to"
          name="yearMax"
          type="range"
          min={min}
          max={max}
          step={1}
          value={to}
          aria-label={t("latestYear")}
          onChange={(e) => onChange([from, Math.max(Number(e.target.value), from)])}
        />
      </div>
      <div className="year-decades" aria-hidden>
        <span>{decades[0]}s</span>
        <span>{decades[Math.floor(decades.length / 2)]}s</span>
        <span>{decades[decades.length - 1]}s</span>
      </div>
    </div>
  );
}
